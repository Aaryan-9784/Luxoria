import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useDispatch, useSelector } from 'react-redux';
import { setFilter, fetchVehicles } from '@/redux/slices/vehicleSlice';
import { Search, MapPin, Car, Layers, ChevronDown } from 'lucide-react';
import { EASE_LUXE, revealOnScroll } from '@/lib/motion';
import { FILTER_OPTIONS } from '../data/vehiclesPageData';

const LuxurySelect = ({ value, onChange, options, placeholder }) => {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleSelect = (selectedValue) => {
    onChange(selectedValue);
    setIsOpen(false);
  };

  return (
    <div ref={ref} className="relative w-full h-full">
      <button 
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        className="flex items-center justify-between w-full cursor-pointer h-full outline-none"
      >
        <span className={value ? "text-primary font-semibold text-sm capitalize" : "text-primary text-sm font-medium"}>
          {value || placeholder}
        </span>
        <ChevronDown className={`w-4 h-4 text-muted transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 5, scale: 0.95 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="absolute top-full left-[-20px] md:left-0 mt-4 w-[240px] bg-white border border-border shadow-2xl rounded-2xl overflow-hidden z-[9999] p-2"
          >
            <div className="max-h-[280px] overflow-y-auto custom-scrollbar flex flex-col gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleSelect('');
                }}
                className={`w-full text-left px-4 py-2.5 rounded-xl text-sm transition-all ${!value ? 'bg-accent/10 text-accent font-bold' : 'text-primary hover:bg-surface hover:text-accent font-medium'}`}
              >
                {placeholder}
              </button>
              {options && options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleSelect(opt);
                  }}
                  className={`w-full text-left px-4 py-2.5 rounded-xl text-sm capitalize transition-all ${value === opt ? 'bg-accent/10 text-accent font-bold' : 'text-primary hover:bg-surface hover:text-accent font-medium'}`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default function SmartSearch() {
  const dispatch = useDispatch();
  const filters = useSelector(state => state.vehicle.filters);

  const [localSearch, setLocalSearch] = useState(filters.search || '');
  const [localCity, setLocalCity] = useState(filters.city || '');
  const [localBrand, setLocalBrand] = useState(filters.brand || '');
  const [localCategory, setLocalCategory] = useState(filters.category || '');
  const [isFocused, setIsFocused] = useState(false);

  // Sync local state with Redux filters when they change externally
  useEffect(() => {
    setLocalSearch(filters.search || '');
    setLocalCity(filters.city || '');
    setLocalBrand(filters.brand || '');
    setLocalCategory(filters.category || '');
  }, [filters]);

  // Debounce search input changes and fetch
  useEffect(() => {
    const timer = setTimeout(() => {
      if (filters.search !== localSearch) {
        dispatch(setFilter({ search: localSearch }));
        dispatch(fetchVehicles());
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [localSearch, dispatch, filters.search]);

  // Debounce city input changes and fetch
  useEffect(() => {
    const timer = setTimeout(() => {
      if (filters.city !== localCity) {
        dispatch(setFilter({ city: localCity }));
        dispatch(fetchVehicles());
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [localCity, dispatch, filters.city]);

  // Handle dropdown changes immediately and fetch
  const handleBrandChange = (value) => {
    setLocalBrand(value);
    dispatch(setFilter({ brand: value }));
    dispatch(fetchVehicles());
  };

  const handleCategoryChange = (value) => {
    setLocalCategory(value);
    dispatch(setFilter({ category: value }));
    dispatch(fetchVehicles());
  };

  // Handle search button click
  const handleSearch = (e) => {
    e.preventDefault();
    dispatch(setFilter({
      search: localSearch,
      city: localCity,
      brand: localBrand,
      category: localCategory,
    }));
    dispatch(fetchVehicles());
    scrollToResults();
  };

  const scrollToResults = () => {
    const el = document.getElementById('vehicle-collection');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <motion.section
      {...revealOnScroll}
      id="smart-search"
      className="relative z-20 -mt-12 md:-mt-14 px-4 md:px-6"
    >
      <div className="max-w-6xl mx-auto">
        {/* Floating Search Bar */}
        <motion.form
          onSubmit={handleSearch}
          className={`bg-white border border-[#ECECEC] p-3 md:px-5 md:py-3.5 rounded-2xl md:rounded-full transition-all duration-300 ${
            isFocused
              ? 'shadow-[0_24px_60px_rgba(0,0,0,0.14),0_0_0_1px_rgba(201,167,93,0.4)]'
              : 'shadow-[0_18px_45px_rgba(0,0,0,0.10)]'
          }`}
        >
          <div className="grid grid-cols-1 md:grid-cols-[1.45fr_auto_1fr_auto_1.1fr_auto_1fr_auto] gap-3 md:gap-0 items-center">
            {/* Vehicle Search */}
            <div className="flex items-center gap-3 px-4 py-3 md:py-1.5 bg-[#F7F7F7] md:bg-transparent rounded-xl md:rounded-none min-w-0">
              <Search className="w-4 h-4 text-[#C9A75D] shrink-0" />
              <div className="flex-1 min-w-0">
                <label className="text-[10px] uppercase tracking-[0.16em] text-[#888888] font-bold block mb-0.5 hidden md:block">Vehicle</label>
                <input
                  type="text"
                  placeholder="Search by name or model..."
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  onFocus={() => setIsFocused(true)}
                  onBlur={() => setIsFocused(false)}
                  className="w-full bg-transparent outline-none text-[#0F0F0F] placeholder:text-[#9CA3AF] text-sm font-medium"
                />
              </div>
            </div>

            <div className="hidden md:block w-px h-9 bg-[#E5E7EB] mx-3" />

            {/* Brand */}
            <div className="flex items-center gap-3 px-4 py-3 md:py-1.5 bg-[#F7F7F7] md:bg-transparent rounded-xl md:rounded-none min-h-[56px] md:min-h-0 min-w-0">
              <Car className="w-4 h-4 text-[#C9A75D] shrink-0" />
              <div className="flex-1 min-w-0 flex flex-col justify-center">
                <label className="text-[10px] uppercase tracking-[0.16em] text-[#888888] font-bold block mb-0.5 hidden md:block">Brand</label>
                <LuxurySelect
                  value={localBrand}
                  onChange={handleBrandChange}
                  options={FILTER_OPTIONS.brand || []}
                  placeholder="All Brands"
                />
              </div>
            </div>

            <div className="hidden md:block w-px h-9 bg-[#E5E7EB] mx-3" />

            {/* Location */}
            <div className="flex items-center gap-3 px-4 py-3 md:py-1.5 bg-[#F7F7F7] md:bg-transparent rounded-xl md:rounded-none min-w-0">
              <MapPin className="w-4 h-4 text-[#C9A75D] shrink-0" />
              <div className="flex-1 min-w-0">
                <label className="text-[10px] uppercase tracking-[0.16em] text-[#888888] font-bold block mb-0.5 hidden md:block">Location</label>
                <input
                  type="text"
                  placeholder="City or region..."
                  value={localCity}
                  onChange={(e) => setLocalCity(e.target.value)}
                  onFocus={() => setIsFocused(true)}
                  onBlur={() => setIsFocused(false)}
                  className="w-full bg-transparent outline-none text-[#0F0F0F] placeholder:text-[#9CA3AF] text-sm font-medium"
                />
              </div>
            </div>

            <div className="hidden md:block w-px h-9 bg-[#E5E7EB] mx-3" />

            {/* Category */}
            <div className="flex items-center gap-3 px-4 py-3 md:py-1.5 bg-[#F7F7F7] md:bg-transparent rounded-xl md:rounded-none min-h-[56px] md:min-h-0 min-w-0">
              <Layers className="w-4 h-4 text-[#C9A75D] shrink-0" />
              <div className="flex-1 min-w-0 flex flex-col justify-center">
                <label className="text-[10px] uppercase tracking-[0.16em] text-[#888888] font-bold block mb-0.5 hidden md:block">Category</label>
                <LuxurySelect
                  value={localCategory}
                  onChange={handleCategoryChange}
                  options={FILTER_OPTIONS.category || []}
                  placeholder="All Categories"
                />
              </div>
            </div>

            {/* Search Button */}
            <div className="md:pl-2">
              <button
                type="submit"
                aria-label="Search vehicles"
                className="w-full md:w-12 h-12 rounded-xl md:rounded-full bg-[#0F0F0F] text-white hover:bg-[#C9A75D] transition-colors duration-300 shadow-md hover:shadow-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span className="md:hidden text-xs font-bold uppercase tracking-wider">Search</span>
              </button>
            </div>
          </div>
        </motion.form>
      </div>
    </motion.section>
  );
}
