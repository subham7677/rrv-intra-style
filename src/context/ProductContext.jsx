import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch
} from 'firebase/firestore';
import { ref, uploadString, getDownloadURL } from 'firebase/storage';
import { db, storage } from '../firebase';
import { PRODUCTS as DEFAULT_PRODUCTS, CATEGORIES as DEFAULT_CATEGORIES } from '../data/products';
import { compressDataUrl } from '../utils/imageUtils';

const ProductContext = createContext();

export function useProducts() {
  const context = useContext(ProductContext);
  if (!context) {
    throw new Error('useProducts must be used within a ProductProvider');
  }
  return context;
}

const STORAGE_KEY = 'rrv_products_v1';
const COLLECTION = 'catalog_products';
const STORAGE_UPLOAD_TIMEOUT_MS = 4500;

function toFirestoreProduct(product) {
  return {
    id: product.id,
    name: product.name,
    price: Number(product.price) || 0,
    oldPrice: product.oldPrice ? Number(product.oldPrice) : null,
    category: product.category || 'Custom Gifts',
    brand: product.brand || 'RRV Intra Style',
    description: product.description || '',
    images: Array.isArray(product.images) && product.images.length > 0 ? product.images : ['/logo.jpeg'],
    sizes: Array.isArray(product.sizes) && product.sizes.length > 0 ? product.sizes : ['Standard'],
    stock: product.stock !== undefined && product.stock !== '' ? Number(product.stock) : 50,
    rating: product.rating !== undefined && product.rating !== '' ? Number(product.rating) : 4.9,
    reviewsCount: product.reviewsCount || 0,
    createdAt: product.createdAt || new Date().toISOString(),
    updatedAt: product.updatedAt || null
  };
}

async function uploadToStorageWithFallback(path, dataUrl) {
  const compressed = await compressDataUrl(dataUrl, 760, 0.72);
  try {
    const storageRef = ref(storage, path);
    const uploadPromise = uploadString(storageRef, compressed, 'data_url').then(() =>
      getDownloadURL(storageRef)
    );
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Storage upload timed out')), STORAGE_UPLOAD_TIMEOUT_MS)
    );
    return await Promise.race([uploadPromise, timeoutPromise]);
  } catch (e) {
    // Firebase Storage may be disabled (Spark plan / 404 / rules); fall back to compressed inline JPEG for Firestore
    console.warn('Firebase Storage unavailable, using compressed image fallback:', e?.message || e);
    return compressed;
  }
}

async function persistImages(productId, images) {
  const next = [];
  for (let i = 0; i < images.length; i += 1) {
    const img = images[i];
    if (typeof img === 'string' && img.startsWith('data:')) {
      next.push(await uploadToStorageWithFallback(`products/${productId}/${i}-${Date.now()}`, img));
    } else {
      next.push(img);
    }
  }
  return next;
}

function formatFirestoreError(err, actionLabel = 'publish') {
  const msg = String(err?.message || '');
  const code = String(err?.code || '');
  if (code === 'permission-denied' || msg.includes('Permission denied') || msg.includes('PERMISSION_DENIED')) {
    return `Saved on this device only. Enable Cloud Firestore (test mode) in Firebase Console (rrv-login) to ${actionLabel} for all customers.`;
  }
  return `Saved on this device only (${msg || 'Firebase sync failed'}). Check Firestore setup in Firebase Console.`;
}

export function ProductProvider({ children }) {
  const [products, setProducts] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.error('Failed to load products from localStorage:', e);
    }
    return DEFAULT_PRODUCTS;
  });

  const [selectedProduct, setSelectedProduct] = useState(null);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [adminEditingProduct, setAdminEditingProduct] = useState(null);
  const [adminSection, setAdminSection] = useState('products');
  const [catalogReady, setCatalogReady] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState('connecting');
  const [cloudSyncError, setCloudSyncError] = useState(null);
  const localSeedRef = React.useRef(products);

  useEffect(() => {
    localSeedRef.current = products;
  }, [products]);

  useEffect(() => {
    let didSeed = false;
    const colRef = collection(db, COLLECTION);

    const unsub = onSnapshot(
      colRef,
      async (snap) => {
        setCloudSyncStatus('connected');
        setCloudSyncError(null);

        if (snap.empty) {
          if (didSeed) {
            setCatalogReady(true);
            return;
          }
          didSeed = true;
          try {
            const extras = (localSeedRef.current || []).filter(
              (p) => !DEFAULT_PRODUCTS.some((d) => d.id === p.id)
            );
            const toSeed = [...DEFAULT_PRODUCTS, ...extras];
            const batch = writeBatch(db);
            for (const p of toSeed) {
              const images = await persistImages(p.id, p.images || ['/logo.jpeg']);
              batch.set(doc(db, COLLECTION, p.id), toFirestoreProduct({ ...p, images }));
            }
            await batch.commit();
          } catch (e) {
            console.error('Failed to seed product catalog:', e);
            setCloudSyncStatus('error');
            setCloudSyncError(e?.message || 'Could not seed cloud catalog');
            setCatalogReady(true);
          }
          return;
        }

        const list = snap.docs.map((d) => {
          const data = d.data();
          return toFirestoreProduct({ ...data, id: d.id });
        });
        list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        setProducts(list);
        setCatalogReady(true);
      },
      (err) => {
        console.error('Failed to sync product catalog:', err);
        setCloudSyncStatus('error');
        setCloudSyncError(err?.message || err?.code || 'Cloud Firestore unavailable');
        setCatalogReady(true);
      }
    );

    return () => unsub();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
    } catch (e) {
      console.error('Failed to save products to localStorage:', e);
    }
  }, [products]);

  useEffect(() => {
    if (selectedProduct) {
      const current = products.find((p) => p.id === selectedProduct.id);
      if (current) {
        setSelectedProduct(current);
      }
    }
  }, [products]);

  const categories = useMemo(() => {
    const set = new Set(['All', ...DEFAULT_CATEGORIES]);
    products.forEach((p) => {
      if (p.category && p.category.trim()) {
        set.add(p.category.trim());
      }
    });
    return Array.from(set);
  }, [products]);

  const addProduct = async (productData) => {
    const newProduct = toFirestoreProduct({
      id: `prod-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      name: productData.name?.trim() || 'Untitled Product',
      price: Number(productData.price) || 0,
      oldPrice: productData.oldPrice ? Number(productData.oldPrice) : null,
      category: productData.category?.trim() || 'Custom Gifts',
      brand: productData.brand?.trim() || 'RRV Intra Style',
      description: productData.description?.trim() || '',
      images:
        Array.isArray(productData.images) && productData.images.length > 0
          ? productData.images
          : ['/logo.jpeg'],
      sizes:
        Array.isArray(productData.sizes) && productData.sizes.length > 0
          ? productData.sizes
          : ['Standard'],
      stock: productData.stock !== undefined && productData.stock !== '' ? Number(productData.stock) : 50,
      rating: productData.rating !== undefined && productData.rating !== '' ? Number(productData.rating) : 4.9,
      reviewsCount: productData.reviewsCount || Math.floor(Math.random() * 20 + 5),
      createdAt: new Date().toISOString()
    });

    const images = await persistImages(newProduct.id, newProduct.images);
    const published = { ...newProduct, images };
    setProducts((prev) => [published, ...prev]);

    const payloadBytes = JSON.stringify(published).length;
    if (payloadBytes > 950000) {
      throw new Error('Product images are too large for a single cloud record. Please upload fewer photos or paste image URLs.');
    }

    try {
      await setDoc(doc(db, COLLECTION, published.id), published);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);
      return published;
    } catch (e) {
      console.error('Failed to publish product:', e);
      setCloudSyncStatus('error');
      setCloudSyncError(e?.message || e?.code || 'Failed to publish to Cloud Firestore');
      throw new Error(formatFirestoreError(e, 'publish'));
    }
  };

  const updateProduct = async (id, updatedData) => {
    const current = products.find((p) => p.id === id);
    if (!current) return;

    const merged = toFirestoreProduct({
      ...current,
      ...updatedData,
      id,
      name: updatedData.name !== undefined ? updatedData.name.trim() : current.name,
      price: updatedData.price !== undefined ? Number(updatedData.price) : current.price,
      oldPrice:
        updatedData.oldPrice !== undefined
          ? updatedData.oldPrice
            ? Number(updatedData.oldPrice)
            : null
          : current.oldPrice,
      category: updatedData.category !== undefined ? updatedData.category.trim() : current.category,
      brand:
        updatedData.brand !== undefined
          ? updatedData.brand.trim()
          : current.brand || 'RRV Intra Style',
      description:
        updatedData.description !== undefined ? updatedData.description.trim() : current.description,
      images:
        Array.isArray(updatedData.images) && updatedData.images.length > 0
          ? updatedData.images
          : current.images,
      sizes:
        Array.isArray(updatedData.sizes) && updatedData.sizes.length > 0
          ? updatedData.sizes
          : current.sizes,
      stock: updatedData.stock !== undefined ? Number(updatedData.stock) : current.stock ?? 50,
      rating: updatedData.rating !== undefined ? Number(updatedData.rating) : current.rating ?? 4.9,
      updatedAt: new Date().toISOString()
    });

    const images = await persistImages(id, merged.images);
    const published = { ...merged, images };
    setProducts((prev) => prev.map((item) => (item.id === id ? published : item)));

    const payloadBytes = JSON.stringify(published).length;
    if (payloadBytes > 950000) {
      throw new Error('Product images are too large for a single cloud record. Please upload fewer photos or paste image URLs.');
    }

    try {
      await setDoc(doc(db, COLLECTION, id), published);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);
      return published;
    } catch (e) {
      console.error('Failed to update product:', e);
      setCloudSyncStatus('error');
      setCloudSyncError(e?.message || e?.code || 'Failed to update in Cloud Firestore');
      throw new Error(formatFirestoreError(e, 'update'));
    }
  };

  const deleteProduct = async (id) => {
    setProducts((prev) => prev.filter((item) => item.id !== id));
    if (selectedProduct && selectedProduct.id === id) {
      setSelectedProduct(null);
    }
    try {
      await deleteDoc(doc(db, COLLECTION, id));
      setCloudSyncStatus('connected');
      setCloudSyncError(null);
    } catch (e) {
      console.error('Failed to delete product in cloud:', e);
      setCloudSyncStatus('error');
      setCloudSyncError(e?.message || e?.code || 'Failed to delete from Cloud Firestore');
      throw new Error('Could not delete this product for all customers. Check Cloud Firestore permissions.');
    }
  };

  const resetToDefaultProducts = async () => {
    setProducts(DEFAULT_PRODUCTS);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      console.error(e);
    }

    try {
      const batch = writeBatch(db);
      products.forEach((p) => {
        batch.delete(doc(db, COLLECTION, p.id));
      });
      DEFAULT_PRODUCTS.forEach((p) => {
        batch.set(doc(db, COLLECTION, p.id), toFirestoreProduct(p));
      });
      await batch.commit();
      setCloudSyncStatus('connected');
      setCloudSyncError(null);
    } catch (e) {
      console.error('Failed to reset cloud catalog:', e);
      setCloudSyncStatus('error');
      setCloudSyncError(e?.message || e?.code || 'Failed to reset Cloud Firestore catalog');
      throw new Error('Could not reset the catalog for all customers. Check Cloud Firestore permissions.');
    }
  };

  const syncLocalCatalogToCloud = async () => {
    try {
      const batch = writeBatch(db);
      for (const p of products) {
        const images = await persistImages(p.id, p.images || ['/logo.jpeg']);
        batch.set(doc(db, COLLECTION, p.id), toFirestoreProduct({ ...p, images }));
      }
      await batch.commit();
      setCloudSyncStatus('connected');
      setCloudSyncError(null);
      return products.length;
    } catch (e) {
      setCloudSyncStatus('error');
      setCloudSyncError(e?.message || e?.code || 'Cloud Firestore sync failed');
      throw new Error(formatFirestoreError(e, 'sync'));
    }
  };

  const openProductDetail = (product) => {
    setSelectedProduct(product);
  };

  const closeProductDetail = () => {
    setSelectedProduct(null);
  };

  const openAdmin = (productToEdit = null, section = 'products') => {
    setAdminEditingProduct(productToEdit);
    setAdminSection(section);
    setIsAdminOpen(true);
  };

  const closeAdmin = () => {
    setIsAdminOpen(false);
    setAdminEditingProduct(null);
    setAdminSection('products');
  };

  const value = {
    products,
    categories,
    catalogReady,
    cloudSyncStatus,
    cloudSyncError,
    addProduct,
    updateProduct,
    deleteProduct,
    resetToDefaultProducts,
    syncLocalCatalogToCloud,
    selectedProduct,
    openProductDetail,
    closeProductDetail,
    isAdminOpen,
    adminEditingProduct,
    adminSection,
    setAdminSection,
    openAdmin,
    closeAdmin
  };

  return (
    <ProductContext.Provider value={value}>
      {children}
    </ProductContext.Provider>
  );
}
