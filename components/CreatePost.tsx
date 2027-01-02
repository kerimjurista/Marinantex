"use client";
import { useState, useRef, useEffect } from "react";
import imageCompression from "browser-image-compression";
import { createClient } from "@/utils/supabase/client"; 
import { Calendar, MapPin, Image as ImageIcon, Loader2, X, Clock, Globe, Building2, BarChart2, Plus, Trash2 } from "lucide-react"; 
import { cn } from "@/utils/cn";
import { ALL_LOCATIONS, LocationItem, LocationType } from "@/utils/locations"; 
import toast from "react-hot-toast";

export default function CreatePost({ userId }: { userId: string }) {
  const [content, setContent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  
  // --- EVENT STATE ---
  const [isEventMode, setIsEventMode] = useState(false);
  const [dateInput, setDateInput] = useState("");
  const [timeInput, setTimeInput] = useState("");
  const [eventLocation, setEventLocation] = useState("");
  
  // --- POLL STATE ---
  const [isPollMode, setIsPollMode] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]); // Start with 2 empty options
  const [pollDuration, setPollDuration] = useState(3); // Default 3 days
  const [isAnonymous, setIsAnonymous] = useState(false);

  // --- LOCATION SEARCH STATE ---
  const [filteredLocations, setFilteredLocations] = useState<LocationItem[]>([]);
  const [showLocationDropdown, setShowLocationDropdown] = useState(false);
  const locationWrapperRef = useRef<HTMLDivElement>(null);
  const [isOverflowVisible, setIsOverflowVisible] = useState(false);

  const supabase = createClient();

  // Mode Switching Logic (Mutually Exclusive)
  const toggleEventMode = () => {
    if (isPollMode) setIsPollMode(false);
    setIsEventMode(!isEventMode);
  };

  const togglePollMode = () => {
    if (isEventMode) setIsEventMode(false);
    setIsPollMode(!isPollMode);
    // Reset options if opening
    if (!isPollMode) setPollOptions(["", ""]); 
  };

  // Animation Overflow Control
  useEffect(() => {
    let timeout: NodeJS.Timeout;
    if (isEventMode || isPollMode) {
      timeout = setTimeout(() => setIsOverflowVisible(true), 300);
    } else {
      setIsOverflowVisible(false);
    }
    return () => clearTimeout(timeout);
  }, [isEventMode, isPollMode]);

  // Click Outside Listener
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (locationWrapperRef.current && !locationWrapperRef.current.contains(event.target as Node)) {
        setShowLocationDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // --- EVENT HANDLERS ---
  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val) {
      const year = parseInt(val.split("-")[0]);
      if (year > 2034) {
        toast.error("Etkinlik tarihi 2034 yılından sonrasına ayarlanamaz.");
        setDateInput("");
        return;
      }
    }
    setDateInput(val);
  };

  const handleLocationChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const userInput = e.target.value;
    setEventLocation(userInput);

    if (userInput.length > 0) {
      const filtered = ALL_LOCATIONS.filter(item => 
        item.name.toLocaleLowerCase('tr').includes(userInput.toLocaleLowerCase('tr'))
      );
      setFilteredLocations(filtered.slice(0, 20));
      setShowLocationDropdown(true);
    } else {
      setShowLocationDropdown(false);
    }
  };

  const selectLocation = (locName: string) => {
    setEventLocation(locName);
    setShowLocationDropdown(false);
  };

  // --- POLL HANDLERS ---
  const handleOptionChange = (index: number, value: string) => {
    const newOptions = [...pollOptions];
    newOptions[index] = value;
    setPollOptions(newOptions);
  };

  const addPollOption = () => {
    if (pollOptions.length >= 4) return;
    setPollOptions([...pollOptions, ""]);
  };

  const removePollOption = (index: number) => {
    if (pollOptions.length <= 2) return;
    const newOptions = pollOptions.filter((_, i) => i !== index);
    setPollOptions(newOptions);
  };

  const getLocationIcon = (type: LocationType) => {
    switch (type) {
        case 'country': return <Globe size={16} className="text-[var(--primary)]" />;
        case 'venue': return <Building2 size={16} className="text-[var(--primary)]" />;
        case 'district': return <MapPin size={16} className="text-[var(--primary)]" />;
        case 'city': return <MapPin size={16} className="text-[var(--success)]" />;
        default: return <MapPin size={16} className="text-[var(--secondary)]" />;
    }
  };

  // --- SUBMIT LOGIC ---
  const handleUpload = async () => {
    if (!content.trim()) return toast.error(isPollMode ? "Anket sorusu boş olamaz!" : "Hukuki bir şeyler yazmalısın!");
    
    setLoading(true);

    try {
      // --- SCENARIO A: CREATE POLL ---
      if (isPollMode) {
        // 1. Validate Options
        const validOptions = pollOptions.filter(o => o.trim().length > 0);
        if (validOptions.length < 2) {
            throw new Error("En az 2 anket seçeneği girmelisiniz.");
        }

        // 2. Calculate Expiry
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + pollDuration);

        // 3. Insert Poll
        const { data: pollData, error: pollError } = await supabase
            .from('polls')
            .insert({
                creator_id: userId,
                question: content,
                is_anonymous: isAnonymous,
                expires_at: expiresAt.toISOString(),
            })
            .select()
            .single();

        if (pollError) throw pollError;

        // 4. Insert Options
        const optionsPayload = validOptions.map((text, index) => ({
            poll_id: pollData.id,
            option_text: text,
            display_order: index
        }));

        const { error: optionsError } = await supabase
            .from('poll_options')
            .insert(optionsPayload);

        if (optionsError) throw optionsError;

        // 5. Success
        toast.success("Anket oluşturuldu!");
        setIsPollMode(false);
        setPollOptions(["", ""]);
        setContent("");
        
        // Notify Parent/Feed (Feed needs to listen for 'new-poll-created')
        const newPollEvent = new CustomEvent('new-poll-created', { detail: pollData });
        window.dispatchEvent(newPollEvent);
      } 
      
      // --- SCENARIO B: CREATE STANDARD POST / EVENT ---
      else {
        let imageUrl = null;
        if (file) {
          const options = { maxSizeMB: 0.2, maxWidthOrHeight: 1080, useWebWorker: true };
          const compressedFile = await imageCompression(file, options);
          const fileName = `${userId}/${Date.now()}.webp`;
          
          const { error: uploadError } = await supabase.storage
            .from("post-attachments")
            .upload(fileName, compressedFile);

          if (uploadError) throw uploadError;

          const { data: urlData } = supabase.storage
            .from("post-attachments")
            .getPublicUrl(fileName);
          
          imageUrl = urlData.publicUrl;
        }

        let finalEventDate = null;
        if (isEventMode && dateInput) {
          const timePart = timeInput || "00:00";
          finalEventDate = new Date(`${dateInput}T${timePart}`).toISOString();
        }

        const payload = {
          user_id: userId,
          content: content,
          image_url: imageUrl,
          category: "teori",
          is_event: isEventMode,
          event_date: finalEventDate,
          event_location: (isEventMode && eventLocation) ? { name: eventLocation } : null,
          event_status: isEventMode ? 'upcoming' : null
        };

        const { data, error: dbError } = await supabase
          .from("posts")
          .insert(payload)
          .select(`
            *, 
            profiles (
              full_name, 
              avatar_url, 
              username, 
              reputation
            )
          `) 
          .single();

        if (dbError) throw dbError;

        const newPostEvent = new CustomEvent('new-post-created', { detail: data });
        window.dispatchEvent(newPostEvent);

        // Reset
        setContent("");
        setFile(null);
        if (isEventMode) {
           setIsEventMode(false);
           setDateInput("");
           setTimeInput("");
           setEventLocation("");
        }
      }

    } catch (error) {
      console.error("Hata:", error);
      toast.error((error instanceof Error ? error.message : '') || "Bir şeyler ters gitti.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div data-workspace-card="" className="p-5">
      
      {/* İÇERİK ALANI */}
      <div className="relative group">
        <textarea
          aria-label="Paylaşım metni"
          className="w-full text-[var(--text)] placeholder:text-[var(--secondary)] p-3 text-base outline-none resize-none min-h-[90px] font-medium leading-relaxed"
          placeholder={
              isEventMode ? "Etkinlik detaylarını, gündemi ve amacı buraya gir..." : 
              isPollMode ? "Takipçilerine sormak istediğin soruyu buraya yaz..." :
              "Hukuki bir analiz paylaş veya topluluğa danış..."
          }
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
      </div>

      {/* --- EVENT SECTION --- */}
      <div className={cn(
        "grid transition-all duration-300 ease-in-out gap-3 px-1",
        isEventMode ? "grid-rows-[1fr] opacity-100 py-4" : "grid-rows-[0fr] opacity-0",
        isOverflowVisible && isEventMode ? "overflow-visible" : "overflow-hidden"
      )}>
        <div className="min-h-0 flex flex-col gap-3">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="flex-1 bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] border border-[var(--border)] rounded-xl flex items-center px-3 py-2.5 focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--primary)_35%,var(--surface))] transition-all">
                  <Calendar size={18} className="text-[var(--secondary)] mr-2 shrink-0" />
                  <input 
                      type="date"
                      max="2034-12-31" 
                      className="!min-h-0 !border-0 !bg-transparent text-sm text-[var(--text)] w-full outline-none font-medium"
                      value={dateInput}
                      onChange={handleDateChange}
                  />
              </div>
              <div className="w-full md:w-1/3 bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] border border-[var(--border)] rounded-xl flex items-center px-3 py-2.5 focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--primary)_35%,var(--surface))] transition-all">
                  <Clock size={18} className="text-[var(--secondary)] mr-2 shrink-0" />
                  <input 
                      type="time"
                      className="!min-h-0 !border-0 !bg-transparent text-sm text-[var(--text)] w-full outline-none font-medium"
                      value={timeInput}
                      onChange={(e) => setTimeInput(e.target.value)}
                  />
              </div>
            </div>

            {/* KONUM DROPDOWN */}
            <div 
                ref={locationWrapperRef}
                className="group relative bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] border border-[var(--border)] rounded-xl flex flex-col justify-center px-3 py-2.5 focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--primary)_35%,var(--surface))] transition-all"
            >
                <div className="flex items-center w-full">
                    <MapPin size={18} className="text-[var(--secondary)] mr-3 group-focus-within:text-[var(--primary)] shrink-0 transition-colors" />
                    <input 
                        type="text"
                        placeholder="Konum, İlçe veya Adliye Ara..."
                        className="!min-h-0 !border-0 !bg-transparent text-sm text-[var(--text)] w-full outline-none placeholder:text-[var(--secondary)] font-medium"
                        value={eventLocation}
                        onChange={handleLocationChange}
                        onFocus={() => eventLocation.length > 0 && setShowLocationDropdown(true)}
                        autoComplete="off"
                    />
                    {eventLocation && (
                        <button onClick={() => {setEventLocation(""); setShowLocationDropdown(false)}} className="text-[var(--secondary)] hover:text-[var(--error)] ml-2">
                           <X size={14} />
                        </button>
                    )}
                </div>

                {showLocationDropdown && (
                    <div className="absolute top-[115%] left-0 w-full max-h-[220px] overflow-y-auto bg-[var(--surface)] border border-[var(--border)] rounded-xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.2)] z-[9999]">
                        {filteredLocations.map((loc, index) => (
                            <div 
                                key={index}
                                onClick={() => selectLocation(loc.name)}
                                className="px-4 py-3 text-sm text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] cursor-pointer border-b border-[var(--border)] last:border-none transition-colors flex items-center gap-3"
                            >
                                <div className="w-8 h-8 rounded-full bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] flex items-center justify-center shrink-0">
                                    {getLocationIcon(loc.type)}
                                </div>
                                <div className="flex flex-col">
                                    <span className="font-medium text-[var(--text)]">{loc.name}</span>
                                    {loc.detail && <span className="text-[10px] text-[var(--secondary)]">{loc.detail}</span>}
                                </div>
                            </div>
                        ))}
                        {filteredLocations.length === 0 && eventLocation && (
                             <div 
                                onClick={() => selectLocation(eventLocation)}
                                className="px-4 py-3 text-sm text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] cursor-pointer transition-colors flex items-center gap-3"
                             >
                                <div className="w-8 h-8 rounded-full bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] flex items-center justify-center shrink-0">
                                    <MapPin size={16} className="text-[var(--secondary)]" />
                                </div>
                                <div className="flex flex-col">
                                    <span className="font-medium text-[var(--text)]">&quot;{eventLocation}&quot;</span>
                                    <span className="text-[10px] text-[var(--secondary)]">Özel Konum Olarak Kullan</span>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
      </div>

      {/* --- POLL SECTION --- */}
      <div className={cn(
        "grid transition-all duration-300 ease-in-out gap-3 px-1",
        isPollMode ? "grid-rows-[1fr] opacity-100 py-4" : "grid-rows-[0fr] opacity-0",
        isOverflowVisible && isPollMode ? "overflow-visible" : "overflow-hidden"
      )}>
        <div className="min-h-0 flex flex-col gap-3">
             {pollOptions.map((option, index) => (
                 <div key={index} className="flex items-center gap-2">
                     <div className="flex-1 bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] border border-[var(--border)] rounded-xl flex items-center px-3 py-2.5 focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--primary)_35%,var(--surface))] transition-all">
                        <span className="text-xs text-[var(--secondary)] mr-2 font-mono">{index + 1}.</span>
                        <input 
                            type="text"
                            placeholder={`Seçenek ${index + 1}`}
                            className="!min-h-0 !border-0 !bg-transparent text-sm text-[var(--text)] w-full outline-none font-medium"
                            value={option}
                            onChange={(e) => handleOptionChange(index, e.target.value)}
                        />
                     </div>
                     {pollOptions.length > 2 && (
                         <button onClick={() => removePollOption(index)} className="p-2 text-[var(--secondary)] hover:text-[var(--error)] hover:bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))] rounded-full transition-colors">
                             <Trash2 size={16} />
                         </button>
                     )}
                 </div>
             ))}
             
             {pollOptions.length < 4 && (
                 <button 
                    onClick={addPollOption}
                    className="flex items-center justify-center gap-2 text-sm text-[var(--primary)] font-medium py-2 hover:bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] rounded-lg transition-colors border border-dashed border-[color-mix(in_srgb,var(--primary)_35%,var(--surface))]"
                 >
                     <Plus size={16} />
                     Seçenek Ekle
                 </button>
             )}

             <div className="flex items-center justify-between mt-2 pt-2 border-t border-[var(--border)]">
                <div className="flex items-center gap-2">
                    <span className="text-xs text-[var(--secondary)] font-medium">Süre:</span>
                    <select 
                        value={pollDuration} 
                        onChange={(e) => setPollDuration(Number(e.target.value))}
                        className="text-xs bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] border border-[var(--border)] rounded-lg p-1.5 outline-none focus:border-[color-mix(in_srgb,var(--primary)_35%,var(--surface))]"
                    >
                        <option value={1}>24 Saat</option>
                        <option value={3}>3 Gün</option>
                        <option value={7}>1 Hafta</option>
                    </select>
                </div>
                <label className="flex items-center gap-2 cursor-pointer group">
                    <input 
                        type="checkbox" 
                        checked={isAnonymous}
                        onChange={(e) => setIsAnonymous(e.target.checked)}
                        className="w-4 h-4 rounded border-[var(--border)] text-[var(--primary)] focus:ring-[color-mix(in_srgb,var(--primary)_35%,var(--surface))]"
                    />
                    <span className="text-xs text-[var(--secondary)] group-hover:text-[var(--text)]">Anonim Oylama</span>
                </label>
             </div>
        </div>
      </div>
      
      {/* BUTONLAR */}
      <div className="flex items-center justify-between pt-3 mt-1">
        <div className="flex items-center gap-1">
            {/* Image Upload (Disabled in Poll Mode) */}
            <label className={cn(
                "p-2.5 rounded-full cursor-pointer transition-all flex items-center justify-center border border-transparent",
                isPollMode ? "opacity-30 cursor-not-allowed" : "hover:bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] hover:text-[var(--secondary)]",
                file ? "bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))] text-[var(--success)] border-[color-mix(in_srgb,var(--success)_35%,var(--surface))]" : "text-[var(--secondary)]"
            )} title="Görsel Ekle">
                <input
                type="file"
                accept="image/*"
                disabled={isPollMode}
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
                <ImageIcon size={20} strokeWidth={1.5} />
            </label>

            {/* Event Toggle */}
            <button 
                onClick={toggleEventMode}
                className={cn(
                "p-2.5 rounded-full transition-all flex items-center justify-center border border-transparent",
                isEventMode 
                    ? "bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] text-[var(--primary)] border-[color-mix(in_srgb,var(--primary)_35%,var(--surface))]" 
                    : "text-[var(--secondary)] hover:bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] hover:text-[var(--secondary)]"
                )}
                title={isEventMode ? "Etkinlik Modunu Kapat" : "Etkinlik Oluştur"}
            >
                {isEventMode ? <X size={20} strokeWidth={1.5} /> : <Calendar size={20} strokeWidth={1.5} />}
            </button>

            {/* Poll Toggle (New) */}
            <button 
                onClick={togglePollMode}
                className={cn(
                "p-2.5 rounded-full transition-all flex items-center justify-center border border-transparent",
                isPollMode
                    ? "bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] text-[var(--primary)] border-[color-mix(in_srgb,var(--primary)_35%,var(--surface))]" 
                    : "text-[var(--secondary)] hover:bg-[color-mix(in_srgb,var(--text)_4%,var(--surface))] hover:text-[var(--secondary)]"
                )}
                title={isPollMode ? "Anket Modunu Kapat" : "Anket Oluştur"}
            >
                {isPollMode ? <X size={20} strokeWidth={1.5} /> : <BarChart2 size={20} strokeWidth={1.5} />}
            </button>
        </div>
        
        <button
          onClick={handleUpload}
          disabled={loading || !content.trim()}
          className={cn(
            "px-6 py-2.5 rounded-xl font-semibold text-sm transition-all duration-200 flex items-center gap-2 transform active:scale-95",
            isEventMode 
                ? " bg-[var(--primary)] hover:bg-[var(--primary)] text-[var(--on-primary,#fff)] shadow-sm " 
            : isPollMode
                ? " bg-[var(--primary)] hover:bg-[var(--primary)] text-[var(--on-primary,#fff)] shadow-sm "
                : "bg-[var(--primary)] hover:bg-[var(--primary)] text-[var(--on-primary,#fff)] shadow-sm ",
            (loading || !content.trim()) && "opacity-50 cursor-not-allowed shadow-none grayscale"
          )}
        >
          {loading && <Loader2 size={14} className="animate-spin" />}
          {isEventMode ? "Etkinliği Paylaş" : isPollMode ? "Anketi Başlat" : "Paylaş"}
        </button>
      </div>

      {file && !isPollMode && (
        <div className="mt-3 px-3 py-1.5 bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))] rounded-lg border border-[color-mix(in_srgb,var(--success)_35%,var(--surface))] text-[11px] font-semibold text-[var(--success)] inline-flex items-center gap-2 animate-in slide-in-from-bottom-2 fade-in">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)] animate-pulse" />
            {file.name}
        </div>
      )}
    </div>
  );
}