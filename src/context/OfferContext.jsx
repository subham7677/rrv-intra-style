import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  writeBatch
} from 'firebase/firestore';
import { ref, uploadString, getDownloadURL } from 'firebase/storage';
import { db, storage } from '../firebase';
import { compressDataUrl } from '../utils/imageUtils';

const OfferContext = createContext();

const STORAGE_KEY = 'rrv_offers_v1';
const COLLECTION = 'offers';
const STORAGE_UPLOAD_TIMEOUT_MS = 4500;

export const DEFAULT_OFFERS = [
  {
    id: 'banner-1',
    title: 'Customized Photo Gifts — Flat 25% OFF',
    subtitle: 'LED Photo Lamps, Heart Cushions & Custom Prints starting at ₹99',
    badge: 'MEGA GIFT SALE',
    ctaText: 'Shop All Gifts',
    imageUrl: '/banners/banner-1.png',
    targetCategory: 'All',
    isActive: true,
    displayOrder: 1
  },
  {
    id: 'banner-2',
    title: 'Light Up Your Memories — LED Lamps & Magic Cups',
    subtitle: 'Rotating Photo Lamps & Heat-Sensitive Glitter Mugs with Same-Day Dispatch',
    badge: 'BESTSELLERS',
    ctaText: 'Explore Lamps',
    imageUrl: '/banners/banner-2.png',
    targetCategory: 'Lamps',
    isActive: true,
    displayOrder: 2
  },
  {
    id: 'banner-3',
    title: 'Gift Love & Comfort — Custom Cushions & Bedsheets',
    subtitle: 'Plush Laser Cushions, Double Bed Sets & Retro Polaroid Bundles',
    badge: 'PREMIUM PRINT',
    ctaText: 'View Cushions',
    imageUrl: '/banners/banner-3.png',
    targetCategory: 'Cushions',
    isActive: true,
    displayOrder: 3
  }
];

function normalizeOffer(offer, index = 0) {
  return {
    id: offer.id || `banner-${Date.now()}-${index}`,
    title: offer.title || 'Special Offer',
    subtitle: offer.subtitle || '',
    badge: offer.badge || 'SPECIAL OFFER',
    ctaText: offer.ctaText || 'Shop Now',
    imageUrl: offer.imageUrl || '/banners/banner-1.png',
    targetCategory: offer.targetCategory || 'All',
    isActive: offer.isActive !== undefined ? Boolean(offer.isActive) : true,
    showOverlayText: Boolean(offer.showOverlayText),
    displayOrder: Number(offer.displayOrder ?? index + 1) || index + 1,
    createdAt: offer.createdAt || new Date().toISOString(),
    updatedAt: offer.updatedAt || null
  };
}

async function persistBannerImage(offerId, imageUrl) {
  if (typeof imageUrl === 'string' && imageUrl.startsWith('data:')) {
    const compressed = await compressDataUrl(imageUrl, 1280, 0.78);
    try {
      const storageRef = ref(storage, `banners/${offerId}-${Date.now()}`);
      const uploadPromise = uploadString(storageRef, compressed, 'data_url').then(() =>
        getDownloadURL(storageRef)
      );
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Storage upload timed out')), STORAGE_UPLOAD_TIMEOUT_MS)
      );
      return await Promise.race([uploadPromise, timeoutPromise]);
    } catch (e) {
      console.warn('Firebase Storage unavailable for banner, using compressed image fallback:', e?.message || e);
      return compressed;
    }
  }
  return imageUrl;
}

export const OfferProvider = ({ children }) => {
  const [allOffers, setAllOffers] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((o, idx) => normalizeOffer(o, idx));
        }
      }
    } catch (e) {
      console.error('Failed to load offers from localStorage:', e);
    }
    return DEFAULT_OFFERS;
  });

  useEffect(() => {
    let didSeed = false;
    const colRef = collection(db, COLLECTION);

    const unsubscribe = onSnapshot(
      colRef,
      async (snapshot) => {
        if (snapshot.empty) {
          if (didSeed) return;
          didSeed = true;
          try {
            const batch = writeBatch(db);
            DEFAULT_OFFERS.forEach((offer, idx) => {
              batch.set(doc(db, COLLECTION, offer.id), normalizeOffer(offer, idx));
            });
            await batch.commit();
          } catch (e) {
            console.warn('Could not seed default banners to Firestore, using local banners:', e);
          }
          return;
        }

        const list = snapshot.docs
          .map((d, idx) => normalizeOffer({ ...d.data(), id: d.id }, idx))
          .sort((a, b) => a.displayOrder - b.displayOrder);
        setAllOffers(list);
      },
      (err) => {
        console.warn('Failed to sync banners from Firestore, using local banners:', err);
      }
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const hasInline = allOffers.some(
      (o) => typeof o.imageUrl === 'string' && o.imageUrl.startsWith('data:')
    );
    if (hasInline) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(allOffers));
    } catch (e) {
      console.error('Failed to save offers to localStorage:', e);
    }
  }, [allOffers]);

  const offers = useMemo(() => {
    const now = Date.now();
    return allOffers
      .filter((offer) => {
        if (!offer.isActive) return false;
        if (offer.startDate?.seconds && offer.startDate.seconds * 1000 > now) return false;
        if (offer.endDate?.seconds && offer.endDate.seconds * 1000 < now) return false;
        return true;
      })
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }, [allOffers]);

  const addOffer = async (offerData) => {
    const id = `banner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const draft = normalizeOffer({
      ...offerData,
      id,
      displayOrder: offerData.displayOrder || allOffers.length + 1,
      createdAt: new Date().toISOString()
    });

    setAllOffers((prev) => [...prev, draft].sort((a, b) => a.displayOrder - b.displayOrder));

    try {
      const uploadedUrl = await persistBannerImage(id, draft.imageUrl);
      const published = { ...draft, imageUrl: uploadedUrl };
      await setDoc(doc(db, COLLECTION, id), published);
      setAllOffers((prev) => prev.map((item) => (item.id === id ? published : item)));
      return published;
    } catch (e) {
      console.error('Failed to publish banner:', e);
      throw new Error('Banner saved on this device only. Check Firebase permissions to sync for all customers.');
    }
  };

  const updateOffer = async (id, data) => {
    const existing = allOffers.find((o) => o.id === id);
    if (!existing) return;

    const updated = normalizeOffer({
      ...existing,
      ...data,
      id,
      updatedAt: new Date().toISOString()
    });

    setAllOffers((prev) =>
      prev.map((item) => (item.id === id ? updated : item)).sort((a, b) => a.displayOrder - b.displayOrder)
    );

    try {
      const uploadedUrl = await persistBannerImage(id, updated.imageUrl);
      const published = { ...updated, imageUrl: uploadedUrl };
      await setDoc(doc(db, COLLECTION, id), published);
      setAllOffers((prev) => prev.map((item) => (item.id === id ? published : item)));
    } catch (e) {
      console.error('Failed to update banner:', e);
      throw new Error('Banner updated on this device only. Check Firebase permissions to sync for all customers.');
    }
  };

  const deleteOffer = async (id) => {
    setAllOffers((prev) => prev.filter((item) => item.id !== id));
    try {
      await deleteDoc(doc(db, COLLECTION, id));
    } catch (e) {
      console.error('Failed to delete banner in Firestore:', e);
      throw new Error('Banner removed locally. Check Firebase permissions to delete for all customers.');
    }
  };

  const toggleOfferActive = async (id, isActive) => {
    setAllOffers((prev) =>
      prev.map((item) => (item.id === id ? { ...item, isActive } : item))
    );
    try {
      await updateDoc(doc(db, COLLECTION, id), {
        isActive,
        updatedAt: new Date().toISOString()
      });
    } catch (e) {
      console.error('Failed to toggle banner status:', e);
    }
  };

  const resetDefaultOffers = async () => {
    setAllOffers(DEFAULT_OFFERS);
    try {
      localStorage.removeItem(STORAGE_KEY);
      const batch = writeBatch(db);
      allOffers.forEach((o) => batch.delete(doc(db, COLLECTION, o.id)));
      DEFAULT_OFFERS.forEach((o, idx) =>
        batch.set(doc(db, COLLECTION, o.id), normalizeOffer(o, idx))
      );
      await batch.commit();
    } catch (e) {
      console.error('Failed to reset banners in Firestore:', e);
    }
  };

  return (
    <OfferContext.Provider
      value={{
        offers,
        allOffers,
        addOffer,
        updateOffer,
        deleteOffer,
        toggleOfferActive,
        resetDefaultOffers
      }}
    >
      {children}
    </OfferContext.Provider>
  );
};

export const useOffers = () => useContext(OfferContext);
