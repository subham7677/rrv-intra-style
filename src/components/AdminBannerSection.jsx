import React, { useState, useRef } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  UploadCloud,
  CheckCircle2,
  RotateCcw,
  Megaphone,
  Eye,
  EyeOff,
  ArrowLeft
} from 'lucide-react';
import { useOffers } from '../context/OfferContext';
import { useProducts } from '../context/ProductContext';
import { useToast } from './Toast';
import { compressImageFile } from '../utils/imageUtils';

export default function AdminBannerSection({ onClose }) {
  const { allOffers, addOffer, updateOffer, deleteOffer, toggleOfferActive, resetDefaultOffers } =
    useOffers();
  const { categories } = useProducts();
  const { addToast } = useToast();

  const [viewMode, setViewMode] = useState('list'); // 'list' | 'form'
  const [editingId, setEditingId] = useState(null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [badge, setBadge] = useState('MEGA OFFER');
  const [ctaText, setCtaText] = useState('Shop Now');
  const [targetCategory, setTargetCategory] = useState('All');
  const [displayOrder, setDisplayOrder] = useState('1');
  const [imageUrl, setImageUrl] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [showOverlayText, setShowOverlayText] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [errors, setErrors] = useState({});

  const fileInputRef = useRef(null);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setSubtitle('');
    setBadge('SPECIAL OFFER');
    setCtaText('Shop Now');
    setTargetCategory('All');
    setDisplayOrder(String(allOffers.length + 1));
    setImageUrl('');
    setIsActive(true);
    setShowOverlayText(false);
    setErrors({});
    setViewMode('list');
  };

  const openAddForm = () => {
    resetForm();
    setViewMode('form');
  };

  const openEditForm = (offer) => {
    setEditingId(offer.id);
    setTitle(offer.title || '');
    setSubtitle(offer.subtitle || '');
    setBadge(offer.badge || 'SPECIAL OFFER');
    setCtaText(offer.ctaText || 'Shop Now');
    setTargetCategory(offer.targetCategory || 'All');
    setDisplayOrder(String(offer.displayOrder ?? 1));
    setImageUrl(offer.imageUrl || '');
    setIsActive(offer.isActive !== false);
    setShowOverlayText(Boolean(offer.showOverlayText));
    setErrors({});
    setViewMode('form');
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      addToast('Please select a valid image file', 'error');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      addToast('Banner image must be under 12MB', 'error');
      return;
    }
    try {
      const compressed = await compressImageFile(file, 1280, 0.78);
      setImageUrl(compressed);
    } catch (err) {
      addToast('Could not process banner image', 'error');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!imageUrl.trim()) errs.imageUrl = 'Please upload or paste a banner image URL';
    if (!title.trim()) errs.title = 'Banner title / alt text is required';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const payload = {
      title: title.trim(),
      subtitle: subtitle.trim(),
      badge: badge.trim() || 'SPECIAL OFFER',
      ctaText: ctaText.trim() || 'Shop Now',
      targetCategory: targetCategory || 'All',
      displayOrder: Math.max(1, Number(displayOrder) || 1),
      imageUrl: imageUrl.trim(),
      isActive,
      showOverlayText
    };

    try {
      if (editingId) {
        await updateOffer(editingId, payload);
        addToast('Advertising banner updated!', 'success');
      } else {
        await addOffer(payload);
        addToast('New advertising banner published!', 'success');
      }
      resetForm();
    } catch (err) {
      addToast(err.message || 'Saved locally (check Firebase permissions)', 'info');
      resetForm();
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteOffer(id);
      setDeleteConfirmId(null);
      addToast('Banner removed', 'info');
    } catch (err) {
      setDeleteConfirmId(null);
      addToast(err.message || 'Banner removed locally', 'info');
    }
  };

  const handleResetBanners = async () => {
    if (window.confirm('Reset top advertising banners back to the default 3 promotional pictures?')) {
      await resetDefaultOffers();
      addToast('Default advertising banners restored', 'info');
      resetForm();
    }
  };

  if (viewMode === 'form') {
    return (
      <form className="admin-body-form" onSubmit={handleSubmit}>
        <div className="form-scroll-content">
          <div className="form-section-banner">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <div>
                <h4>{editingId ? 'Edit Advertising Banner' : 'Add New Advertising Picture'}</h4>
                <p>Recommended wide landscape size (16:5 ratio, e.g. 1600×500) like Flipkart hero banners.</p>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setViewMode('list')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <ArrowLeft size={14} />
                <span>Back</span>
              </button>
            </div>
          </div>

          <div className="admin-form-grid">
            <div className="admin-form-group col-span-2">
              <label className="admin-form-label required">Advertising Picture</label>
              <div className="image-uploader-box">
                <div
                  className="upload-dropzone"
                  onClick={() => fileInputRef.current && fileInputRef.current.click()}
                >
                  <UploadCloud size={26} className="upload-icon" />
                  <div className="upload-dropzone-text">
                    <span className="upload-main-text">Click to upload advertising banner image</span>
                    <span className="upload-sub-text">PNG, JPG, WEBP up to 8MB (wide banner recommended)</span>
                  </div>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleImageUpload}
                    accept="image/*"
                    style={{ display: 'none' }}
                  />
                </div>

                <div className="upload-or-divider">
                  <span>OR PASTE IMAGE URL</span>
                </div>

                <input
                  type="text"
                  placeholder="/banners/banner-1.png or https://..."
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  className={`admin-form-input ${errors.imageUrl ? 'input-error' : ''}`}
                />
              </div>
              {errors.imageUrl && <span className="field-error-text">{errors.imageUrl}</span>}

              {imageUrl && (
                <div className="banner-preview-box">
                  <img src={imageUrl} alt="Banner Preview" className="banner-preview-img" />
                </div>
              )}
            </div>

            <div className="admin-form-group col-span-2">
              <label className="admin-form-label required">Banner Title / Alt Description</label>
              <input
                type="text"
                placeholder="e.g. Festive Sale — Flat 25% OFF on LED Photo Lamps"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={`admin-form-input ${errors.title ? 'input-error' : ''}`}
              />
              {errors.title && <span className="field-error-text">{errors.title}</span>}
            </div>

            <div className="admin-form-group col-span-2">
              <label className="admin-form-label">Subtitle (optional, shown if text overlay is enabled)</label>
              <input
                type="text"
                placeholder="e.g. Customized gifts starting at ₹99 • Same-day dispatch"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="admin-form-input"
              />
            </div>

            <div className="admin-form-group">
              <label className="admin-form-label">Target Category on Click</label>
              <select
                value={targetCategory}
                onChange={(e) => setTargetCategory(e.target.value)}
                className="admin-form-select"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'All' ? 'All Products' : cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="admin-form-group">
              <label className="admin-form-label">CTA Button Text</label>
              <input
                type="text"
                placeholder="Shop Now"
                value={ctaText}
                onChange={(e) => setCtaText(e.target.value)}
                className="admin-form-input"
              />
            </div>

            <div className="admin-form-group">
              <label className="admin-form-label">Badge Text (if overlay enabled)</label>
              <input
                type="text"
                placeholder="MEGA SALE"
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                className="admin-form-input"
              />
            </div>

            <div className="admin-form-group">
              <label className="admin-form-label">Display Order</label>
              <input
                type="number"
                min="1"
                value={displayOrder}
                onChange={(e) => setDisplayOrder(e.target.value)}
                className="admin-form-input"
              />
            </div>

            <div className="admin-form-group col-span-2">
              <div className="banner-checkbox-row">
                <label className="banner-checkbox-label">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                  />
                  <span>Active (show on top of website)</span>
                </label>

                <label className="banner-checkbox-label">
                  <input
                    type="checkbox"
                    checked={showOverlayText}
                    onChange={(e) => setShowOverlayText(e.target.checked)}
                  />
                  <span>Show text card overlay (disable if image already has text)</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        <div className="admin-modal-footer">
          <button type="button" className="btn-secondary" onClick={() => setViewMode('list')}>
            Cancel
          </button>
          <button type="submit" className="btn-admin-save">
            <CheckCircle2 size={18} />
            <span>{editingId ? 'Update Ad Banner' : 'Publish Ad Banner'}</span>
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="admin-body-list">
      <div className="admin-toolbar">
        <div className="admin-stats-badge">
          <Megaphone size={15} />
          <span>{allOffers.length} Top Advertising Banners</span>
        </div>

        <button type="button" className="btn-admin-add-new" onClick={openAddForm}>
          <Plus size={16} />
          <span>Add Ad Picture</span>
        </button>
      </div>

      <div className="admin-table-container">
        {allOffers.length === 0 ? (
          <div className="admin-empty-state">
            <Megaphone size={44} className="admin-empty-icon" />
            <h4>No advertising banners yet</h4>
            <p>Add wide Flipkart-style promotional banners to showcase offers at the top of your site.</p>
            <button type="button" className="btn-admin-add-new" onClick={openAddForm}>
              <Plus size={16} />
              <span>Add Advertising Banner</span>
            </button>
          </div>
        ) : (
          <div className="admin-banners-grid">
            {allOffers.map((offer) => (
              <div key={offer.id} className={`admin-banner-card ${!offer.isActive ? 'inactive' : ''}`}>
                <div className="admin-banner-thumb-wrap">
                  <img src={offer.imageUrl} alt={offer.title} className="admin-banner-thumb" />
                  <span className="admin-banner-order">#{offer.displayOrder}</span>
                  <span className={`admin-banner-status ${offer.isActive ? 'live' : 'paused'}`}>
                    {offer.isActive ? 'LIVE' : 'HIDDEN'}
                  </span>
                </div>

                <div className="admin-banner-card-body">
                  <h4 className="admin-banner-title">{offer.title}</h4>
                  <p className="admin-banner-meta">
                    Clicks to: <strong>{offer.targetCategory || 'All'}</strong> • Button: {offer.ctaText || 'Shop Now'}
                  </p>

                  <div className="admin-banner-actions">
                    <button
                      type="button"
                      className="btn-banner-toggle"
                      onClick={() => toggleOfferActive(offer.id, !offer.isActive)}
                      title={offer.isActive ? 'Hide banner' : 'Show banner'}
                    >
                      {offer.isActive ? <EyeOff size={15} /> : <Eye size={15} />}
                      <span>{offer.isActive ? 'Hide' : 'Show'}</span>
                    </button>

                    <button
                      type="button"
                      className="btn-action-edit"
                      onClick={() => openEditForm(offer)}
                      title="Edit Banner"
                    >
                      <Edit2 size={15} />
                    </button>

                    {deleteConfirmId === offer.id ? (
                      <div className="admin-delete-confirm-box">
                        <button
                          type="button"
                          className="btn-confirm-yes"
                          onClick={() => handleDelete(offer.id)}
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          className="btn-confirm-no"
                          onClick={() => setDeleteConfirmId(null)}
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn-action-delete"
                        onClick={() => setDeleteConfirmId(offer.id)}
                        title="Delete Banner"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="admin-modal-footer">
        <button type="button" className="btn-admin-reset-default" onClick={handleResetBanners}>
          <RotateCcw size={14} />
          <span>Reset Default Ad Banners</span>
        </button>
        <button type="button" className="btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
