"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BedDouble, MapPin, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { hotelStatus, stayNights } from "@/lib/hotels";
import { CURRENCIES } from "@/lib/finances";
import { useDebounced } from "@/lib/use-debounced";
import type { CityStop, HotelStay, HotelStayStatus, PlaceSearchResult } from "@/lib/types";

export type HotelQuoteDraft = Omit<HotelStay, "id">;

function dayLabel(date: string) {
  return new Date(`${date}T00:00:00.000Z`).toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

export function HotelQuoteDialog({
  cities,
  currency,
  dates,
  destination,
  hotel,
  onClose,
  onDelete,
  onSave,
}: {
  cities: CityStop[];
  currency: string;
  dates: string[];
  destination: string;
  hotel?: HotelStay | null;
  onClose: () => void;
  onDelete?: (id: string) => void;
  onSave: (stay: HotelQuoteDraft) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<PlaceSearchResult | null>(hotel ? { fsqPlaceId: "", name: hotel.name, address: hotel.address, neighborhood: "", coordinates: hotel.coordinates, category: "Stay" } : null);
  const [manual, setManual] = useState(Boolean(hotel));
  const [name, setName] = useState(hotel?.name ?? "");
  const [address, setAddress] = useState(hotel?.address ?? "");
  const [coordinates, setCoordinates] = useState<[number, number] | null>(hotel?.coordinates ?? null);
  const [cityId, setCityId] = useState(hotel?.cityId ?? cities[0]?.id ?? "");
  const [startDate, setStartDate] = useState(hotel?.startDate ?? dates[0] ?? "");
  const [endDate, setEndDate] = useState(hotel?.endDate ?? dates[1] ?? dates[0] ?? "");
  const [status, setStatus] = useState<HotelStayStatus>(hotel ? hotelStatus(hotel) : "shortlisted");
  const [roomType, setRoomType] = useState(hotel?.roomType ?? "");
  const [guestCount, setGuestCount] = useState(hotel?.guestCount != null ? String(hotel.guestCount) : "2");
  const [rating, setRating] = useState(hotel?.rating != null ? String(hotel.rating) : "");
  const [reviewCount, setReviewCount] = useState(hotel?.reviewCount != null ? String(hotel.reviewCount) : "");
  const [price, setPrice] = useState(hotel?.priceCents != null ? (hotel.priceCents / 100).toFixed(2) : "");
  const [stayCurrency, setStayCurrency] = useState(hotel?.currency || currency);
  const [priceIncludesTaxes, setPriceIncludesTaxes] = useState(hotel?.priceIncludesTaxes ?? true);
  const [refundable, setRefundable] = useState(hotel?.refundable == null ? "" : hotel.refundable ? "yes" : "no");
  const [deadlineDate, setDeadlineDate] = useState(hotel?.cancellationDeadline?.slice(0, 10) ?? "");
  const [deadlineTime, setDeadlineTime] = useState(hotel?.cancellationDeadline?.slice(11, 16) ?? "");
  const [timezone, setTimezone] = useState(hotel?.timezone ?? "");
  const [sourceUrl, setSourceUrl] = useState(hotel?.sourceUrl ?? "");
  const [credit, setCredit] = useState(hotel?.creditCents ? (hotel.creditCents / 100).toFixed(2) : "");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!selected && !manual) inputRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [manual, onClose, selected]);

  const searchQuery = useDebounced(query.trim());
  const search = useQuery({
    queryKey: ["hotel-quote-search", searchQuery, destination],
    queryFn: async () => {
      const response = await fetch(`/api/places/autocomplete?q=${encodeURIComponent(searchQuery)}&near=${encodeURIComponent(destination)}`);
      if (!response.ok) throw new Error("Hotel search is unavailable right now.");
      return (await response.json()) as { results: PlaceSearchResult[] };
    },
    enabled: searchQuery.length >= 2 && !manual && !hotel,
  });

  async function locateAddress() {
    if (!address.trim()) return;
    const response = await fetch(`/api/cities/geocode?q=${encodeURIComponent(address)}`);
    const body = await response.json() as { coordinates?: [number, number] | null };
    if (!body.coordinates) { setError("That address could not be located. Try a fuller address."); return; }
    setCoordinates(body.coordinates);
    setError("");
  }

  function save() {
    const stayName = (manual || hotel ? name : selected?.name || name).trim();
    const stayAddress = (manual || hotel ? address : selected?.address || address).trim();
    const stayCoordinates = selected?.coordinates ?? coordinates;
    if (!stayName || !stayCoordinates) { setError("Choose a hotel or pin a full address first."); return; }
    if (!startDate || !endDate || endDate < startDate) { setError("Check-out must be on or after check-in."); return; }
    const priceCents = price.trim() ? Math.round(Number(price) * 100) : null;
    if (price.trim() && (!Number.isFinite(priceCents) || priceCents! < 0)) { setError("Enter the full-stay price, including taxes and fees."); return; }
    const creditCents = credit.trim() ? Math.round(Number(credit) * 100) : null;
    onSave({
      cityId,
      name: stayName,
      address: stayAddress,
      coordinates: stayCoordinates,
      startDate,
      endDate,
      status: hotel?.status === "booked" ? "booked" : status === "booked" ? hotel?.status ?? "planned" : status,
      roomType: roomType.trim(),
      guestCount: guestCount ? Number(guestCount) : null,
      rating: rating ? Number(rating) : null,
      reviewCount: reviewCount ? Number(reviewCount) : null,
      priceCents,
      currency: stayCurrency,
      priceIncludesTaxes,
      cancellationDeadline: deadlineDate ? `${deadlineDate}T${deadlineTime || "00:00"}` : null,
      timezone: timezone.trim() || null,
      refundable: refundable === "" ? null : refundable === "yes",
      sourceUrl: sourceUrl.trim() || null,
      creditCents,
    });
    onClose();
  }

  const choosing = !hotel && !selected && !manual;
  const nights = startDate && endDate ? stayNights(startDate, endDate) : 0;
  const checkoutDates = dates.filter((date) => !startDate || date >= startDate);

  return <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="place-dialog hotel-dialog hotel-quote-dialog" role="dialog" aria-modal="true" aria-labelledby="hotel-quote-title">
      <header>{!choosing && !hotel ? <button className="icon-button" onClick={() => { setSelected(null); setManual(false); }} aria-label="Back to hotel search"><ArrowLeft size={19} /></button> : <span className="dialog-step">Stay details</span>}<button className="icon-button" onClick={onClose} aria-label="Close" type="button"><X size={20} /></button></header>
      {choosing ? <>
        <h2 id="hotel-quote-title">Add a stay</h2>
        <div className="place-search-box"><Search size={20} /><input ref={inputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search hotels in ${destination}`} aria-label="Search hotels" /></div>
        <p className="search-hint">Pick a result or <button className="inline-action" onClick={() => setManual(true)} type="button">enter the stay yourself</button>.</p>
        <div className="search-results" aria-live="polite">
          {search.isFetching ? <p className="search-state">Looking for a stay…</p> : null}
          {search.data?.results.map((place) => <button className="search-result" onClick={() => { setSelected(place); setName(place.name); setAddress(place.address); setCoordinates(place.coordinates); }} key={place.fsqPlaceId} type="button"><span className="result-pin"><BedDouble size={17} /></span><span><strong>{place.name}</strong><small>{place.address}</small></span><span className="category-tag result-category category-stay">Stay</span></button>)}
        </div>
      </> : <>
        <p className="eyebrow"><BedDouble size={13} /> Hotel stay</p>
        <h2 id="hotel-quote-title">{hotel ? `Edit ${hotel.name}` : selected?.name || name || "Add a stay"}</h2>
        {manual || hotel ? <>
          <label className="field-label"><span>Hotel name</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label className="field-label"><span>Address</span><div className="url-input"><MapPin size={16} /><input value={address} onChange={(event) => setAddress(event.target.value)} /></div></label>
          <button className="button button-ghost hotel-locate" onClick={locateAddress} type="button">{coordinates ? "Address pinned" : "Pin this address"} <MapPin size={16} /></button>
        </> : <p className="selected-address"><MapPin size={15} /> {selected?.address}</p>}
        <div className="hotel-date-grid">
          <label className="field-label"><span>City</span><select value={cityId} onChange={(event) => setCityId(event.target.value)}>{cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}</select></label>
          <label className="field-label"><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value as HotelStayStatus)} disabled={hotel?.status === "booked"}><option value="shortlisted">Shortlisted</option><option value="planned">Planned</option>{hotel?.status === "booked" ? <option value="booked">Booked</option> : null}</select></label>
          <label className="field-label"><span>Check-in</span><select value={startDate} onChange={(event) => { setStartDate(event.target.value); if (endDate < event.target.value) setEndDate(event.target.value); }}>{dates.map((date) => <option key={date} value={date}>{dayLabel(date)}</option>)}</select></label>
          <label className="field-label"><span>Check-out</span><select value={endDate} onChange={(event) => setEndDate(event.target.value)}>{checkoutDates.map((date) => <option key={date} value={date}>{dayLabel(date)}</option>)}</select></label>
        </div>
        <p className="hotel-date-hint">{nights} {nights === 1 ? "night" : "nights"}. Selecting a stay never marks it booked.</p>
        <div className="hotel-date-grid">
          <label className="field-label"><span>Room type</span><input value={roomType} onChange={(event) => setRoomType(event.target.value)} placeholder="Deluxe Double" /></label>
          <label className="field-label"><span>Guests</span><input inputMode="numeric" value={guestCount} onChange={(event) => setGuestCount(event.target.value)} /></label>
          <label className="field-label"><span>Rating</span><input inputMode="decimal" value={rating} onChange={(event) => setRating(event.target.value)} placeholder="9.6" /></label>
          <label className="field-label"><span>Reviews</span><input inputMode="numeric" value={reviewCount} onChange={(event) => setReviewCount(event.target.value)} placeholder="41" /></label>
          <label className="field-label"><span>Full-stay price</span><input inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} placeholder="450.00" /></label>
          <label className="field-label"><span>Currency</span><select value={stayCurrency} onChange={(event) => setStayCurrency(event.target.value)}>{Array.from(new Set([currency, ...CURRENCIES])).map((code) => <option key={code}>{code}</option>)}</select></label>
        </div>
        <label className="hotel-check"><input checked={priceIncludesTaxes} onChange={(event) => setPriceIncludesTaxes(event.target.checked)} type="checkbox" /> Price includes taxes and fees</label>
        <div className="hotel-date-grid">
          <label className="field-label"><span>Cancellation</span><select value={refundable} onChange={(event) => setRefundable(event.target.value)}><option value="">Unknown</option><option value="yes">Refundable</option><option value="no">Nonrefundable</option></select></label>
          <label className="field-label"><span>Property time zone</span><input value={timezone} onChange={(event) => setTimezone(event.target.value)} placeholder="Asia/Seoul" /></label>
          <label className="field-label"><span>Cancel by date</span><input type="date" value={deadlineDate} onChange={(event) => setDeadlineDate(event.target.value)} /></label>
          <label className="field-label"><span>Local time</span><input type="time" value={deadlineTime} onChange={(event) => setDeadlineTime(event.target.value)} /></label>
        </div>
        <label className="field-label"><span>Source link</span><input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://" /></label>
        <label className="field-label"><span>Unverified credit <small>left out of the total</small></span><input inputMode="decimal" value={credit} onChange={(event) => setCredit(event.target.value)} placeholder="0.00" /></label>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="flight-dialog-actions">{hotel && onDelete ? <button className="button button-ghost" onClick={() => { onDelete(hotel.id); onClose(); }} type="button">Remove stay</button> : <span />}<button className="button button-ink" onClick={save} type="button">Save stay</button></div>
      </>}
    </section>
  </div>;
}
