import React, { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Megaphone, ArrowRight } from 'lucide-react';
import { useOffers } from '../context/OfferContext';
import { useAuth } from '../context/AuthContext';

export default function PromoBannerCarousel({ onSelectCategory, onManageAds }) {
  const { offers } = useOffers();
  const { isOwner } = useAuth();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartX = useRef(null);

  const totalSlides = offers.length;

  useEffect(() => {
    if (currentIndex >= totalSlides && totalSlides > 0) {
      setCurrentIndex(0);
    }
  }, [totalSlides, currentIndex]);

  useEffect(() => {
    if (totalSlides <= 1 || isPaused) return;
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % totalSlides);
    }, 4500);
    return () => clearInterval(timer);
  }, [totalSlides, isPaused]);

  if (totalSlides === 0) {
    if (!isOwner) return null;
    return (
      <section className="fk-banner-section">
        <div className="fk-banner-empty-owner">
          <Megaphone size={22} />
          <span>No active advertising banners. Add one from Owner Admin!</span>
          {onManageAds && (
            <button className="fk-manage-ads-btn inline" onClick={onManageAds}>
              + Add Advertising Banner
            </button>
          )}
        </div>
      </section>
    );
  }

  const goPrev = (e) => {
    e?.stopPropagation();
    setCurrentIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  };

  const goNext = (e) => {
    e?.stopPropagation();
    setCurrentIndex((prev) => (prev + 1) % totalSlides);
  };

  const handleBannerClick = (offer) => {
    if (onSelectCategory && offer.targetCategory) {
      onSelectCategory(offer.targetCategory);
    }
    const target = document.getElementById('products-gallery');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e) => {
    if (touchStartX.current === null) return;
    const diff = touchStartX.current - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 40) {
      if (diff > 0) {
        goNext();
      } else {
        goPrev();
      }
    }
    touchStartX.current = null;
  };

  return (
    <section
      className="fk-banner-section"
      aria-label="Promotional Advertising Banners"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="fk-carousel-container">
        {isOwner && onManageAds && (
          <button
            type="button"
            className="fk-manage-ads-btn"
            onClick={(e) => {
              e.stopPropagation();
              onManageAds();
            }}
            title="Manage Top Advertising Banners (Owner Only)"
          >
            <Megaphone size={14} />
            <span>Manage Ad Banners</span>
          </button>
        )}

        <div
          className="fk-carousel-track"
          style={{ transform: `translateX(-${currentIndex * 100}%)` }}
        >
          {offers.map((offer) => (
            <div
              key={offer.id}
              className="fk-carousel-slide"
              onClick={() => handleBannerClick(offer)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleBannerClick(offer);
                }
              }}
              aria-label={offer.title || 'Promotional Banner'}
            >
              <img
                src={offer.imageUrl}
                alt={offer.title || 'RRV Intra Style Promotional Offer'}
                className="fk-slide-image"
              />

              {offer.showOverlayText && (
                <div className="fk-slide-overlay-card">
                  {offer.badge && <span className="fk-slide-badge">{offer.badge}</span>}
                  {offer.title && <h2 className="fk-slide-title">{offer.title}</h2>}
                  {offer.subtitle && <p className="fk-slide-subtitle">{offer.subtitle}</p>}
                </div>
              )}

              <div className="fk-slide-cta-pill">
                <span>{offer.ctaText || 'Shop Now'}</span>
                <ArrowRight size={14} />
              </div>
            </div>
          ))}
        </div>

        {totalSlides > 1 && (
          <>
            <button
              type="button"
              className="fk-nav-arrow prev"
              onClick={goPrev}
              aria-label="Previous advertising banner"
            >
              <ChevronLeft size={22} />
            </button>
            <button
              type="button"
              className="fk-nav-arrow next"
              onClick={goNext}
              aria-label="Next advertising banner"
            >
              <ChevronRight size={22} />
            </button>

            <div className="fk-dots-bar" role="tablist" aria-label="Banner slides">
              {offers.map((offer, idx) => (
                <button
                  key={offer.id || idx}
                  type="button"
                  role="tab"
                  aria-selected={idx === currentIndex}
                  aria-label={`Go to banner ${idx + 1}`}
                  className={`fk-dot ${idx === currentIndex ? 'active' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setCurrentIndex(idx);
                  }}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
