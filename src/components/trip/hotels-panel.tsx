"use client";

import { BedDouble, ExternalLink, Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { formatMoney } from "@/lib/finances";
import {
  budgetRemainderCents,
  formatCancellation,
  formatStayRange,
  groupStaysByCity,
  hotelStatus,
  isSelectedStay,
  selectedStayTotalCents,
  stayNights,
  stayPriceLabel,
} from "@/lib/hotels";
import type { CityStop, HotelStay } from "@/lib/types";

export function HotelsPanel({
  budgetCents,
  cities,
  currency,
  destination,
  hotels,
  onAdd,
  onBudgetChange,
  onEdit,
  onSelect,
}: {
  budgetCents?: number | null;
  cities: CityStop[];
  currency: string;
  destination: string;
  hotels: HotelStay[];
  onAdd: () => void;
  onBudgetChange: (cents: number | null) => void;
  onEdit: (hotel: HotelStay) => void;
  onSelect: (hotel: HotelStay, selected: boolean) => void;
}) {
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [budgetDraft, setBudgetDraft] = useState(budgetCents != null ? (budgetCents / 100).toFixed(0) : "");
  const groups = useMemo(() => groupStaysByCity(hotels, cities, destination), [cities, destination, hotels]);
  const total = selectedStayTotalCents(hotels);
  const remainder = budgetRemainderCents(total, budgetCents);
  const compared = hotels.filter((stay) => compareIds.includes(stay.id));

  function toggleCompare(id: string) {
    setCompareIds((current) => current.includes(id) ? current.filter((item) => item !== id) : current.length >= 3 ? current : [...current, id]);
  }

  return (
    <section className="hotels-panel" aria-label="Trip hotels">
      <div className="money-summary hotels-summary">
        <div>
          <small>Selected stays</small>
          <strong>{formatMoney(total, currency)}</strong>
        </div>
        <div>
          <small>Hotel budget</small>
          <strong>{budgetCents != null ? formatMoney(budgetCents, currency) : "Not set"}</strong>
        </div>
        <div>
          <small>{remainder == null ? "Against budget" : remainder >= 0 ? "Left in budget" : "Over budget"}</small>
          <strong>{remainder == null ? "—" : formatMoney(Math.abs(remainder), currency)}</strong>
        </div>
      </div>
      <form className="hotels-budget" onSubmit={(event) => {
        event.preventDefault();
        const next = budgetDraft.trim() ? Math.round(Number(budgetDraft) * 100) : null;
        onBudgetChange(next != null && Number.isFinite(next) ? next : null);
      }}>
        <label className="field-label"><span>Hotels-only budget</span><input aria-label="Hotels-only budget" inputMode="decimal" value={budgetDraft} onChange={(event) => setBudgetDraft(event.target.value)} placeholder="700" /></label>
        <button className="button button-small" type="submit">Save budget</button>
        <p>Totals use selected stays only. Backups and unverified credits stay out. Selecting a stay plans it and never books it.</p>
      </form>
      <div className="hotels-toolbar">
        <button className="button button-ink" onClick={onAdd} type="button"><Plus size={16} /> Add a stay</button>
        <small>{compareIds.length ? `${compareIds.length} selected to compare` : "Compare up to three stays"}</small>
      </div>
      {compared.length >= 2 ? (
        <div className="hotels-compare" role="table" aria-label="Stay comparison">
          <div className="hotels-compare-row hotels-compare-head" role="row">
            <span>Stay</span>
            {compared.map((stay) => <strong key={stay.id}>{stay.name}</strong>)}
          </div>
          {[
            ["Dates", (stay: HotelStay) => formatStayRange(stay.startDate, stay.endDate)],
            ["Nights", (stay: HotelStay) => String(stayNights(stay.startDate, stay.endDate))],
            ["Room", (stay: HotelStay) => stay.roomType || "—"],
            ["Guests", (stay: HotelStay) => stay.guestCount != null ? String(stay.guestCount) : "—"],
            ["Rating", (stay: HotelStay) => stay.rating != null ? `${stay.rating.toFixed(1)}/10${stay.reviewCount != null ? ` (${stay.reviewCount})` : ""}` : "—"],
            ["Full stay", (stay: HotelStay) => stayPriceLabel(stay, currency)],
            ["Cancel by", (stay: HotelStay) => stay.refundable === false ? "Nonrefundable" : formatCancellation(stay.cancellationDeadline, stay.timezone) || "—"],
            ["Status", (stay: HotelStay) => hotelStatus(stay)],
          ].map(([label, value]) => (
            <div className="hotels-compare-row" key={String(label)} role="row">
              <span>{label as string}</span>
              {compared.map((stay) => <span key={stay.id}>{(value as (stay: HotelStay) => string)(stay)}</span>)}
            </div>
          ))}
        </div>
      ) : null}
      {groups.length ? groups.map((group) => (
        <section className="hotels-city" key={group.cityId ?? group.city}>
          <h3>{group.city}</h3>
          <ul>
            {group.stays.map((stay) => {
              const status = hotelStatus(stay);
              const selected = isSelectedStay(stay);
              const nights = stayNights(stay.startDate, stay.endDate);
              return (
                <li className={`hotel-card${selected ? " selected" : ""}`} key={stay.id}>
                  <div className="hotel-card-head">
                    <span className="hotel-card-icon"><BedDouble size={16} /></span>
                    <div>
                      <strong>{stay.name}</strong>
                      <small>{formatStayRange(stay.startDate, stay.endDate)} · {nights} {nights === 1 ? "night" : "nights"}</small>
                    </div>
                    <em className={`hotel-status hotel-status-${status}`}>{status === "shortlisted" ? "Shortlisted" : status === "booked" ? "Booked" : "Planned"}</em>
                  </div>
                  <dl className="hotel-card-meta">
                    {stay.roomType ? <div><dt>Room</dt><dd>{stay.roomType}</dd></div> : null}
                    {stay.guestCount != null ? <div><dt>Guests</dt><dd>{stay.guestCount}</dd></div> : null}
                    {stay.rating != null ? <div><dt>Rating</dt><dd>{stay.rating.toFixed(1)}/10{stay.reviewCount != null ? ` · ${stay.reviewCount} reviews` : ""}</dd></div> : null}
                    <div><dt>Full stay</dt><dd>{stayPriceLabel(stay, currency)}{stay.priceIncludesTaxes === false ? " before taxes" : " including taxes and fees"}</dd></div>
                    <div><dt>Cancel by</dt><dd>{stay.refundable === false ? "Nonrefundable" : formatCancellation(stay.cancellationDeadline, stay.timezone) || "Not set"}</dd></div>
                    {stay.creditCents ? <div><dt>Credit</dt><dd>{formatMoney(stay.creditCents, stay.currency || currency)} unverified, left out of the total</dd></div> : null}
                  </dl>
                  {stay.sourceUrl ? <a className="hotel-source" href={stay.sourceUrl} rel="noreferrer" target="_blank">Source listing <ExternalLink size={13} /></a> : null}
                  <div className="hotel-card-actions">
                    <label><input checked={compareIds.includes(stay.id)} onChange={() => toggleCompare(stay.id)} type="checkbox" /> Compare</label>
                    {status !== "booked" ? (
                      <button className="button button-small" onClick={() => onSelect(stay, !selected)} type="button">{selected ? "Move to shortlist" : selectedStayTotalCents(hotels) ? "Use this stay" : "Select stay"}</button>
                    ) : null}
                    <button className="button button-ghost button-small" onClick={() => onEdit(stay)} type="button"><Pencil size={14} /> Edit</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )) : (
        <div className="empty-filter">
          <p>No stays yet. Add hotels to compare prices, keep a backup, and send check-in dates to the Agenda.</p>
          <button onClick={onAdd} type="button">Add the first stay <Plus size={15} /></button>
        </div>
      )}
    </section>
  );
}
