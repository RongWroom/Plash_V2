import React, { useState, useEffect, useRef } from 'react';
import { resolveLocation, reverseGeocode } from '../services/geminiService';

interface IntakeFormProps {
  onStartSearch: (data: {
    userName: string;
    location: string;
    eventType: string;
    date: string;
    budget: string;
    description: string;
    tags: string[];
    images: string[];
  }) => void;
  isProcessing: boolean;
}

const PREDEFINED_TAGS = [
  "Cinematic", "Minimalist", "Candid", "Fine Art", "Moody", 
  "Bright & Airy", "LGBTQ+ Friendly", "Documentary", "Editorial", "Traditional"
];

const ROTATING_PLACES = [
  "London, UK", "New York, USA", "Paris, France", "Tokyo, Japan", 
  "Berlin, Germany", "Sydney, Australia", "Milan, Italy", "Austin, Texas",
  "Barcelona, Spain", "Toronto, Canada"
];

const IntakeForm: React.FC<IntakeFormProps> = ({ onStartSearch, isProcessing }) => {
  const [userName, setUserName] = useState('');
  const [location, setLocation] = useState('');
  const [eventType, setEventType] = useState('Wedding');
  const [dateType, setDateType] = useState('Anytime');
  const [specificDate, setSpecificDate] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  
  const [locationSuggestions, setLocationSuggestions] = useState<string[]>([]);
  const [isResolvingLocation, setIsResolvingLocation] = useState(false);
  const [showLocationDropdown, setShowLocationDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const debounceTimer = useRef<number | null>(null);

  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [isLocating, setIsLocating] = useState(false);

  // Auto-focus name on mount
  const nameInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nameInputRef.current?.focus();
  }, []);

  useEffect(() => {
    if ("geolocation" in navigator) {
      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords;
          const detected = await reverseGeocode(latitude, longitude);
          if (detected) {
            setLocation(detected);
          }
          setIsLocating(false);
        },
        () => {
          setIsLocating(false);
        },
        { timeout: 5000 }
      );
    }
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setPlaceholderIndex(prev => (prev + 1) % ROTATING_PLACES.length);
    }, 2500);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowLocationDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLocationChange = (val: string) => {
    setLocation(val);
    setShowLocationDropdown(true);

    if (debounceTimer.current) clearTimeout(debounceTimer.current);

    if (val.length >= 2) {
      setIsResolvingLocation(true);
      debounceTimer.current = window.setTimeout(async () => {
        const suggestions = await resolveLocation(val);
        setLocationSuggestions(suggestions);
        setIsResolvingLocation(false);
      }, 300);
    } else {
      setLocationSuggestions([]);
      setIsResolvingLocation(false);
    }
  };

  const selectLocation = (loc: string) => {
    setLocation(loc);
    setShowLocationDropdown(false);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    files.forEach(file => {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImages(prev => [...prev, reader.result as string].slice(0, 3));
      };
      reader.readAsDataURL(file);
    });
  };

  const toggleTag = (tag: string) => {
    setSelectedTags(prev => 
      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userName.trim()) {
      alert("Please provide your name to personalize outreach.");
      nameInputRef.current?.focus();
      return;
    }
    if (!location.trim()) {
      alert("Please specify a location.");
      return;
    }
    const finalDate = dateType === 'Specific Date' ? (specificDate || 'TBD') : dateType;
    onStartSearch({ 
      userName,
      location, 
      eventType, 
      date: finalDate, 
      budget: 'Flexible', 
      description: `STRICT SEARCH: Must be a ${eventType} specialist in ${location}. Preferred aesthetic: ${selectedTags.join(', ')}.`, 
      tags: selectedTags,
      images 
    });
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4">
      <div className="bg-[#111827]/30 backdrop-blur-md border border-white/5 rounded-[40px] p-12 md:p-20 shadow-2xl relative overflow-hidden group/form">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-1/2 bg-blue-500/5 blur-[120px] pointer-events-none group-hover/form:bg-blue-500/10 transition-all duration-700" />
        
        <form onSubmit={handleSubmit} className="relative z-10 flex flex-col items-center">
          
          <div className="text-2xl md:text-5xl font-light text-center leading-[1.6] md:leading-[1.5] text-white">
            Hello, my name is{' '}
            <span className="relative inline-block">
              <input
                ref={nameInputRef}
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                className={`bg-transparent border-b border-white/20 px-2 pb-1 min-w-[200px] md:min-w-[300px] text-center focus:outline-none focus:border-blue-500/50 transition-all duration-500 ${userName ? 'font-serif italic text-blue-400' : 'text-gray-500'}`}
                placeholder="Full Name"
                required
              />
            </span>
            .<br />
            I am looking for a{' '}
            <span className="relative inline-block">
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                className="bg-transparent border-b border-blue-500/50 px-2 pb-1 text-blue-400 focus:outline-none cursor-pointer hover:border-blue-400 transition-colors appearance-none min-w-[150px] text-center"
              >
                <option className="bg-slate-900 text-white">Wedding</option>
                <option className="bg-slate-900 text-white">Editorial</option>
                <option className="bg-slate-900 text-white">Headshots</option>
                <option className="bg-slate-900 text-white">Commercial</option>
              </select>
            </span>
            {' '}photographer,
            <br className="hidden md:block" />
            in{' '}
            <div className="relative inline-block" ref={dropdownRef}>
              <input
                type="text"
                value={location}
                onChange={(e) => handleLocationChange(e.target.value)}
                onFocus={() => {
                  if (locationSuggestions.length > 0) setShowLocationDropdown(true);
                }}
                className="bg-transparent border-b border-white/20 px-2 pb-1 min-w-[280px] text-gray-200 focus:outline-none focus:border-blue-500/50 transition-colors text-center font-light placeholder-gray-600"
                placeholder={isLocating ? "Locating..." : ROTATING_PLACES[placeholderIndex]}
              />
              {(isResolvingLocation || isLocating) && (
                <div className="absolute right-0 top-1/2 -translate-y-1/2">
                  <div className="w-3 h-3 border-t-2 border-blue-500 border-solid rounded-full animate-spin" />
                </div>
              )}
              {showLocationDropdown && (locationSuggestions.length > 0) && (
                <div className="absolute z-[100] top-full left-1/2 -translate-x-1/2 mt-4 w-full min-w-[300px] bg-[#1a1c21] border border-white/10 rounded-2xl shadow-2xl overflow-hidden backdrop-blur-xl animate-in fade-in slide-in-from-top-2">
                  {locationSuggestions.map((loc, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => selectLocation(loc)}
                      className="w-full text-left px-6 py-4 text-xs font-bold uppercase tracking-widest text-gray-400 hover:text-white hover:bg-white/5 transition-all border-b border-white/5 last:border-none"
                    >
                      {loc}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {' '}on{' '}
            <span className="relative inline-block">
              {dateType === 'Specific Date' ? (
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={specificDate}
                    onChange={(e) => setSpecificDate(e.target.value)}
                    className="bg-transparent border-b border-blue-500/50 px-2 pb-1 text-blue-400 focus:outline-none cursor-pointer transition-colors text-center font-light"
                    autoFocus
                  />
                  <button 
                    type="button" 
                    onClick={() => setDateType('Anytime')}
                    className="text-xs text-gray-600 hover:text-white transition-colors"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <select
                  value={dateType}
                  onChange={(e) => setDateType(e.target.value)}
                  className="bg-transparent border-b border-blue-500/50 px-2 pb-1 text-blue-400 focus:outline-none cursor-pointer hover:border-blue-400 transition-colors appearance-none text-center"
                >
                  <option className="bg-slate-900 text-white">Anytime</option>
                  <option className="bg-slate-900 text-white">Next 3 Months</option>
                  <option className="bg-slate-900 text-white">Next 6 Months</option>
                  <option className="bg-slate-900 text-white">Specific Date</option>
                </select>
              )}
            </span>
          </div>

          <div className="mt-12 flex flex-col items-center gap-6 w-full">
            <label className="text-[9px] font-bold text-gray-600 uppercase tracking-[0.4em]">Primary Aesthetic & Values</label>
            <div className="flex flex-wrap justify-center gap-3 max-w-2xl">
              {PREDEFINED_TAGS.map(tag => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`px-6 py-2 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all border ${
                    selectedTags.includes(tag) 
                    ? 'bg-blue-600 border-blue-500 text-white shadow-[0_0_15px_rgba(37,99,235,0.4)]' 
                    : 'bg-white/5 border-white/10 text-gray-500 hover:border-white/20'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-16 flex flex-col items-center gap-10 w-full">
            <button
              disabled={isProcessing}
              type="submit"
              className={`group flex items-center justify-center gap-3 bg-[#1d4ed8] text-white px-12 py-5 rounded-full font-bold text-sm tracking-widest uppercase transition-all shadow-[0_10px_40px_rgb(29,78,216,0.3)] hover:shadow-[0_10px_50px_rgb(29,78,216,0.5)] hover:scale-[1.02] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              {isProcessing ? 'Sourcing Professionals...' : 'Start Curation'}
              <span className="text-xl group-hover:translate-x-1 transition-transform">→</span>
            </button>

            <div className="flex flex-col items-center">
              <label className="cursor-pointer group flex flex-col items-center gap-3">
                <div className="flex -space-x-3 hover:space-x-1 transition-all">
                  {images.length > 0 ? (
                    images.map((img, i) => (
                      <img key={i} src={img} className="w-10 h-10 rounded-full border-2 border-[#111] object-cover shadow-xl" />
                    ))
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-gray-500 group-hover:text-blue-400 group-hover:bg-blue-500/5 transition-all">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                    </div>
                  )}
                </div>
                <span className="text-[10px] text-gray-500 font-bold uppercase tracking-[0.3em] group-hover:text-blue-400 transition-colors text-center">
                  {images.length > 0 ? `${images.length} Aesthetic References Loaded` : 'Upload Visual References'}
                </span>
                <input type="file" className="hidden" accept="image/*" onChange={handleImageUpload} multiple />
              </label>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default IntakeForm;