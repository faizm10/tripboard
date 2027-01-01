"use client";

import { CalendarDays, LocateFixed, MapPin, Minus, Plus, Sparkles, TramFront, X } from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { hotelDistanceLabel, type MapSuggestion } from "@/lib/assistant/suggestions";
import type { CityLocation } from "@/lib/cities";
import { getColorTheme, subscribeToTheme } from "@/lib/color-theme";
import { formatWeekdayDate } from "@/lib/dates";
import { nameNeedsAddressLookup } from "@/lib/google-maps";
import { LEG_LAYERS, LEG_SOURCE, TRANSIT_KINDS, TRANSIT_LAYERS, legLayers, transitLayers } from "@/lib/map-layers";
import type { LegCollection, LegProperties } from "@/lib/map-legs";
import { categoryIconSvg } from "@/lib/category-icons";
import { buildGoogleMapsPlaceUrl } from "@/lib/navigation";
import { readTransitLayer, subscribeTransitLayer, writeTransitLayer } from "@/lib/transit-layer-preference";
import { PLACE_CATEGORIES, type HotelStay, type Place, type PlaceCategory } from "@/lib/types";

const FALLBACK_CENTER: [number, number] = [-9.1393, 38.7139];
const MAP_STYLES = { light: "mapbox://styles/mapbox/light-v11", dark: "mapbox://styles/mapbox/dark-v11" };
const getServerTheme = () => "light" as const;
const previewNameLookups = new Map<string, Promise<string | null>>();

type TripMapProps = {
  destination: string;
  hotels: HotelStay[];
  places: Place[];
  routeCoordinates: [number, number][];
  routeNumbers: ReadonlyMap<string, number>;
  selectedId: string;
  /** One line per leg between the shown stops, each styled by how you travel it. */
  legs?: LegCollection | null;
  mapToken?: string;
  onSelect: (id: string) => void;
  /** Places the trip assistant suggested, pinned with letters until they're added or cleared. */
  suggestions?: MapSuggestion[];
  focusedSuggestionId?: string | null;
  onFocusSuggestion?: (id: string | null) => void;
  onAddSuggestion?: (suggestion: MapSuggestion) => void;
  onClearSuggestions?: () => void;
};

const NO_SUGGESTIONS: MapSuggestion[] = [];

async function lookupCityLocation(query: string, signal?: AbortSignal): Promise<CityLocation | null> {
  const response = await fetch(`/api/cities/geocode?q=${encodeURIComponent(query)}`, { signal });
  if (!response.ok) return null;
  const body = (await response.json()) as { coordinates?: [number, number] | null; bbox?: CityLocation["bbox"] };
  if (!body.coordinates) return null;
  return { coordinates: body.coordinates, bbox: body.bbox };
}

function showCity(map: import("mapbox-gl").Map, location: CityLocation, animate: boolean) {
  if (location.bbox) {
    map.fitBounds(
      [
        [location.bbox[0], location.bbox[1]],
        [location.bbox[2], location.bbox[3]],
      ],
      { padding: 56, maxZoom: 13, duration: animate ? 1400 : 0 },
    );
    return;
  }
  if (animate) {
    map.flyTo({ center: location.coordinates, zoom: 12, essential: true, duration: 1400 });
    return;
  }
  map.jumpTo({ center: location.coordinates, zoom: 12 });
}

function previewSubtitle(place: Place) {
  return place.address || place.neighborhood || "Address unavailable";
}

function previewDay(place: Place) {
  return place.plannedDate ? formatWeekdayDate(place.plannedDate) : "Not scheduled";
}

function lookupPreviewName(place: Place) {
  if (!nameNeedsAddressLookup(place.name, place.address)) return Promise.resolve(null);
  const key = `${place.address}:${place.coordinates.join(",")}`;
  const cached = previewNameLookups.get(key);
  if (cached) return cached;
  const params = new URLSearchParams({
    address: place.address,
    lng: String(place.coordinates[0]),
    lat: String(place.coordinates[1]),
  });
  const request = fetch(`/api/places/resolve-name?${params}`)
    .then((response) => response.ok ? response.json() as Promise<{ name?: unknown }> : null)
    .then((body) => typeof body?.name === "string" ? body.name : null)
    .catch(() => null);
  previewNameLookups.set(key, request);
  return request;
}

/** A pin shows the stop's number on the day route, or its category's line icon. */
function pinLabel(place: Place, number?: number) {
  return place.plannedDate && number !== undefined ? String(number) : null;
}

function placePinClass(place: Place, selectedId: string) {
  return `place-pin pin-${place.category.toLowerCase()}${!place.plannedDate ? " unplanned" : ""}${place.id === selectedId ? " selected" : ""}`;
}

function appendPlacePinFace(element: HTMLElement, place: Place, number?: number) {
  const face = document.createElement("span");
  face.className = "place-pin-face";
  face.ariaHidden = "true";
  const label = pinLabel(place, number);
  if (label) face.textContent = label;
  else face.innerHTML = categoryIconSvg(place.category);
  element.append(face);
}

function PlacePinFace({ place, number }: { place: Place; number?: number }) {
  const label = pinLabel(place, number);
  return label
    ? <span className="place-pin-face" aria-hidden="true">{label}</span>
    : <span className="place-pin-face" aria-hidden="true" dangerouslySetInnerHTML={{ __html: categoryIconSvg(place.category) }} />;
}

function createPreviewCard(place: Place) {
  const card = document.createElement("div");
  card.className = "map-preview-card";

  const copy = document.createElement("span");
  copy.className = "map-preview-copy";

  const title = document.createElement("strong");
  title.textContent = place.name;

  void lookupPreviewName(place).then((name) => {
    if (name) title.textContent = name;
  });

  const day = document.createElement("span");
  day.className = "map-preview-day";
  day.textContent = previewDay(place);

  const addressRow = document.createElement("span");
  addressRow.className = "map-preview-address";

  const subtitle = document.createElement("small");
  subtitle.textContent = previewSubtitle(place);

  const mapsLink = document.createElement("a");
  mapsLink.href = buildGoogleMapsPlaceUrl(place);
  mapsLink.target = "_blank";
  mapsLink.rel = "noreferrer";
  mapsLink.ariaLabel = `Open ${place.name} in Google Maps`;
  mapsLink.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 10c0 4.8-5.4 10.3-7.4 12.2a.9.9 0 0 1-1.2 0C9.4 20.3 4 14.8 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/></svg>';

  addressRow.append(subtitle, mapsLink);
  copy.append(title, day, addressRow);
  card.append(copy);
  return card;
}

function createHotelPreviewCard(hotel: HotelStay) {
  const card = document.createElement("div");
  card.className = "map-preview-card hotel-preview-card";
  const copy = document.createElement("span");
  copy.className = "map-preview-copy";
  const title = document.createElement("strong");
  title.textContent = hotel.name;
  const subtitle = document.createElement("small");
  subtitle.textContent = hotel.address || "Home base";
  copy.append(title, subtitle);
  card.append(copy);
  return card;
}

function suggestionMeta(suggestion: MapSuggestion) {
  return [suggestion.category, suggestion.neighborhood, hotelDistanceLabel(suggestion.fromHotel, { short: true })].filter(Boolean).join(" · ");
}

function suggestionAddLabel(suggestion: MapSuggestion) {
  return suggestion.plannedDate ? `Add to ${formatWeekdayDate(suggestion.plannedDate)}` : "Add to trip";
}

function createSuggestionCard(suggestion: MapSuggestion, onAdd: () => void) {
  const card = document.createElement("div");
  card.className = "map-preview-card suggestion-preview-card";
  const kicker = document.createElement("span");
  kicker.className = "suggestion-preview-kicker";
  kicker.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="11" height="11" fill="currentColor"><path d="M12 2l2.2 6.3L20.5 10l-6.3 2.2L12 18.5l-2.2-6.3L3.5 10l6.3-1.7z"/></svg>';
  kicker.append(`AI pick ${suggestion.label}`);
  const title = document.createElement("strong");
  title.textContent = suggestion.name;
  const meta = document.createElement("small");
  meta.textContent = suggestionMeta(suggestion);
  card.append(kicker, title, meta);
  if (suggestion.reason) {
    const reason = document.createElement("p");
    reason.textContent = suggestion.reason;
    card.append(reason);
  }
  const add = document.createElement("button");
  add.type = "button";
  add.className = "suggestion-preview-add";
  add.textContent = `+ ${suggestionAddLabel(suggestion)}`;
  add.addEventListener("click", (event) => {
    event.stopPropagation();
    onAdd();
  });
  card.append(add);
  return card;
}

function MapPlacePreview({ place }: { place: Place }) {
  const [resolvedTitle, setResolvedTitle] = useState<{ address: string; name: string } | null>(null);

  useEffect(() => {
    let active = true;
    void lookupPreviewName(place).then((name) => {
      if (active && name) setResolvedTitle({ address: place.address, name });
    });
    return () => { active = false; };
  }, [place]);
  const title = resolvedTitle?.address === place.address ? resolvedTitle.name : place.name;

  return (
    <span className="map-preview-card">
      <span className="map-preview-copy">
        <strong>{title}</strong>
        <span className="map-preview-day"><CalendarDays size={12} />{previewDay(place)}</span>
        <span className="map-preview-address">
          <small>{previewSubtitle(place)}</small>
          <a
            href={buildGoogleMapsPlaceUrl(place)}
            aria-label={`Open ${place.name} in Google Maps`}
            onClick={(event) => event.stopPropagation()}
            rel="noreferrer"
            target="_blank"
          >
            <MapPin size={14} />
          </a>
        </span>
      </span>
    </span>
  );
}

function MapHotelPreview({ hotel }: { hotel: HotelStay }) {
  return <span className="map-preview-card hotel-preview-card"><span className="map-preview-copy"><strong>{hotel.name}</strong><small>{hotel.address || "Home base"}</small></span></span>;
}

export function TripMap({
  destination,
  hotels,
  places,
  routeCoordinates,
  routeNumbers,
  selectedId,
  legs = null,
  mapToken,
  onSelect,
  suggestions = NO_SUGGESTIONS,
  focusedSuggestionId = null,
  onFocusSuggestion,
  onAddSuggestion,
  onClearSuggestions,
}: TripMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("mapbox-gl").Map | null>(null);
  const mapboxRef = useRef<typeof import("mapbox-gl").default | null>(null);
  const markersRef = useRef<Map<string, import("mapbox-gl").Marker>>(new Map());
  const popupsRef = useRef<Map<string, import("mapbox-gl").Popup>>(new Map());
  const suggestionMarkersRef = useRef<Map<string, { marker: import("mapbox-gl").Marker; popup: import("mapbox-gl").Popup; wrapper: HTMLElement }>>(new Map());
  const fittedSuggestionsRef = useRef("");
  const suggestionKey = suggestions.map((item) => item.fsqPlaceId).join("|");
  const focusSuggestion = useEffectEvent((id: string | null) => onFocusSuggestion?.(id));
  const addSuggestion = useEffectEvent((suggestion: MapSuggestion) => onAddSuggestion?.(suggestion));
  const shownDestinationRef = useRef("");
  const initialDestinationRef = useRef(destination);
  const [mapReady, setMapReady] = useState(false);
  const currentStyleRef = useRef("");
  const styleReadyRef = useRef(false);
  const [styleVersion, setStyleVersion] = useState(0);
  const theme = useSyncExternalStore(subscribeToTheme, getColorTheme, getServerTheme);
  const transitOn = useSyncExternalStore(subscribeTransitLayer, readTransitLayer, () => false);
  const unplannedCount = places.filter((place) => !place.plannedDate).length;
  const categoryCounts = PLACE_CATEGORIES.map((category) => ({ category, count: places.filter((place) => place.category === category).length })).filter(({ count }) => count > 0);
  const numbered = places.some((place) => place.plannedDate && routeNumbers.has(place.id));
  const routeSignature = routeCoordinates.map(([lng, lat]) => `${lng},${lat}`).join("|");
  const routeData = useMemo(() => ({
    type: "Feature" as const,
    properties: {},
    geometry: { type: "LineString" as const, coordinates: routeSignature ? routeSignature.split("|").map((pair) => pair.split(",").map(Number) as [number, number]) : [] },
  }), [routeSignature]);

  useEffect(() => {
    if (!mapToken || !containerRef.current) return;
    let active = true;
    const markerMap = markersRef.current;
    const popupMap = popupsRef.current;
    const suggestionMap = suggestionMarkersRef.current;
    const openingDestination = initialDestinationRef.current;

    async function mountMap() {
      const mapboxPackage = await import("mapbox-gl");
      const location = await lookupCityLocation(openingDestination).catch(() => null);
      if (!active || !containerRef.current) return;
      const mapboxgl = mapboxPackage.default;
      mapboxRef.current = mapboxgl;
      mapboxgl.accessToken = mapToken;
      currentStyleRef.current = MAP_STYLES[getColorTheme()];
      const map = new mapboxgl.Map({
        container: containerRef.current,
        style: currentStyleRef.current,
        center: location?.coordinates ?? FALLBACK_CENTER,
        zoom: 12,
        attributionControl: false,
      });
      mapRef.current = map;
      map.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-right");
      map.on("style.load", () => {
        styleReadyRef.current = true;
        setStyleVersion((version) => version + 1);
      });
      map.on("load", () => {
        if (location) {
          showCity(map, location, false);
          shownDestinationRef.current = openingDestination;
        }
        setMapReady(true);
      });
    }

    mountMap();
    return () => {
      active = false;
      popupMap.forEach((popup) => popup.remove());
      popupMap.clear();
      markerMap.forEach((marker) => marker.remove());
      markerMap.clear();
      suggestionMap.forEach(({ marker, popup }) => { popup.remove(); marker.remove(); });
      suggestionMap.clear();
      fittedSuggestionsRef.current = "";
      mapRef.current?.remove();
      mapRef.current = null;
      mapboxRef.current = null;
      styleReadyRef.current = false;
      shownDestinationRef.current = "";
    };
  }, [mapToken]);

  useEffect(() => {
    const style = MAP_STYLES[theme];
    const map = mapRef.current;
    if (!mapReady || !map || currentStyleRef.current === style) return;
    currentStyleRef.current = style;
    styleReadyRef.current = false;
    map.setStyle(style, { diff: false, localFontFamily: undefined, localIdeographFontFamily: "sans-serif" });
  }, [mapReady, theme]);

  useEffect(() => {
    const map = mapRef.current;
    const container = containerRef.current;
    if (!mapReady || !map || !container) return;
    // Mobile toggles the map with display:none. Mapbox only watches window
    // resize, so observe its actual container when the map becomes visible.
    const resize = () => {
      if (!container.clientWidth || !container.clientHeight) return;
      map.resize();
      const coordinates = routeData.geometry.coordinates;
      if (!coordinates.length) return;
      const lngs = coordinates.map(([lng]) => lng);
      const lats = coordinates.map(([, lat]) => lat);
      map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], {
        padding: { top: 64, right: 44, bottom: Math.min(140, container.clientHeight / 4), left: 44 },
        maxZoom: 15,
        duration: 0,
      });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    return () => observer.disconnect();
  }, [mapReady, routeData]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !destination.trim()) return;
    if (shownDestinationRef.current === destination) return;
    const controller = new AbortController();
    lookupCityLocation(destination, controller.signal)
      .then((location) => {
        if (!location || !mapRef.current) return;
        showCity(mapRef.current, location, true);
        shownDestinationRef.current = destination;
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [destination, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    const mapboxgl = mapboxRef.current;
    if (!mapReady || !map || !mapboxgl) return;

    popupsRef.current.forEach((popup) => popup.remove());
    popupsRef.current.clear();
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current.clear();
    for (const hotel of hotels) {
      const wrapper = document.createElement("div");
      wrapper.className = "mapbox-marker-with-preview mapbox-hotel-marker";
      const element = document.createElement("button");
      element.className = "mapbox-hotel-pin";
      element.type = "button";
      element.ariaLabel = `Hotel: ${hotel.name}`;
      element.innerHTML = categoryIconSvg("Stay", 16);
      wrapper.append(element);
      const previewCard = createHotelPreviewCard(hotel);
      const popup = new mapboxgl.Popup({ className: "place-map-popup", closeButton: false, closeOnClick: false, focusAfterOpen: false, maxWidth: "260px", offset: 18 }).setDOMContent(previewCard);
      const showPreview = () => { wrapper.classList.add("preview-open"); popup.setLngLat(hotel.coordinates).addTo(map); };
      const hidePreview = () => { wrapper.classList.remove("preview-open"); popup.remove(); };
      element.addEventListener("mouseenter", showPreview); element.addEventListener("focus", showPreview);
      element.addEventListener("mouseleave", hidePreview); element.addEventListener("blur", hidePreview);
      const marker = new mapboxgl.Marker({ element: wrapper, anchor: "bottom" }).setLngLat(hotel.coordinates).addTo(map);
      markersRef.current.set(`hotel-${hotel.id}`, marker); popupsRef.current.set(`hotel-${hotel.id}`, popup);
    }
    for (const place of places) {
      const wrapper = document.createElement("div");
      wrapper.className = "mapbox-marker-with-preview";
      const element = document.createElement("button");
      const unplanned = !place.plannedDate;
      element.className = placePinClass(place, selectedId);
      element.type = "button";
      element.ariaLabel = `Select ${place.name}, ${unplanned ? "needs a day" : `planned for ${place.plannedDate}`}, ${place.category}, ${previewSubtitle(place)}`;
      appendPlacePinFace(element, place, routeNumbers.get(place.id));
      element.addEventListener("click", () => onSelect(place.id));
      wrapper.append(element);
      const previewCard = createPreviewCard(place);
      const popup = new mapboxgl.Popup({
        className: "place-map-popup",
        closeButton: false,
        closeOnClick: false,
        focusAfterOpen: false,
        maxWidth: "260px",
        offset: 18,
      }).setDOMContent(previewCard);
      let closeTimer: number | null = null;
      const clearCloseTimer = () => {
        if (!closeTimer) return;
        window.clearTimeout(closeTimer);
        closeTimer = null;
      };
      const showPreview = () => {
        clearCloseTimer();
        wrapper.classList.add("preview-open");
        popup.setLngLat(place.coordinates).addTo(map);
      };
      const hidePreview = () => {
        clearCloseTimer();
        closeTimer = window.setTimeout(() => {
          wrapper.classList.remove("preview-open");
          popup.remove();
        }, 120);
      };
      element.addEventListener("mouseenter", showPreview);
      element.addEventListener("focus", showPreview);
      element.addEventListener("mouseleave", hidePreview);
      element.addEventListener("blur", hidePreview);
      previewCard.addEventListener("mouseenter", clearCloseTimer);
      previewCard.addEventListener("mouseleave", hidePreview);
      const marker = new mapboxgl.Marker({ element: wrapper, anchor: "bottom" }).setLngLat(place.coordinates).addTo(map);
      markersRef.current.set(place.id, marker);
      popupsRef.current.set(place.id, popup);
    }

  }, [hotels, mapReady, onSelect, places, routeNumbers, selectedId]);

  useEffect(() => {
    const map = mapRef.current;
    const mapboxgl = mapboxRef.current;
    if (!mapReady || !map || !mapboxgl) return;
    const markers = suggestionMarkersRef.current;
    markers.forEach(({ marker, popup }) => { popup.remove(); marker.remove(); });
    markers.clear();
    for (const suggestion of suggestions) {
      const wrapper = document.createElement("div");
      wrapper.className = "mapbox-marker-with-preview mapbox-suggestion-marker";
      const element = document.createElement("button");
      element.className = "mapbox-suggestion-pin";
      element.type = "button";
      element.ariaLabel = `AI suggestion ${suggestion.label}: ${suggestion.name}, ${suggestion.category}`;
      element.textContent = suggestion.label;
      wrapper.append(element);
      const popup = new mapboxgl.Popup({ className: "place-map-popup suggestion-map-popup", closeButton: false, closeOnClick: false, focusAfterOpen: false, maxWidth: "270px", offset: 20 })
        .setDOMContent(createSuggestionCard(suggestion, () => addSuggestion(suggestion)));
      let closeTimer: number | null = null;
      const keepOpen = () => { if (closeTimer) window.clearTimeout(closeTimer); closeTimer = null; };
      const show = () => { keepOpen(); wrapper.classList.add("preview-open"); popup.setLngLat(suggestion.coordinates).addTo(map); };
      const hide = () => {
        keepOpen();
        closeTimer = window.setTimeout(() => {
          if (wrapper.classList.contains("focused")) return;
          wrapper.classList.remove("preview-open");
          popup.remove();
        }, 160);
      };
      element.addEventListener("mouseenter", show);
      element.addEventListener("focus", show);
      element.addEventListener("mouseleave", hide);
      element.addEventListener("blur", hide);
      element.addEventListener("click", () => focusSuggestion(wrapper.classList.contains("focused") ? null : suggestion.fsqPlaceId));
      // The popup element only exists once it opens; the same listener is never added twice.
      popup.on("open", () => {
        popup.getElement()?.addEventListener("mouseenter", keepOpen);
        popup.getElement()?.addEventListener("mouseleave", hide);
      });
      const marker = new mapboxgl.Marker({ element: wrapper, anchor: "bottom" }).setLngLat(suggestion.coordinates).addTo(map);
      markers.set(suggestion.fsqPlaceId, { marker, popup, wrapper });
    }
  }, [mapReady, suggestions]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    for (const [id, { popup, wrapper, marker }] of suggestionMarkersRef.current) {
      const focused = id === focusedSuggestionId;
      wrapper.classList.toggle("focused", focused);
      if (focused) {
        wrapper.classList.add("preview-open");
        popup.setLngLat(marker.getLngLat()).addTo(map);
        map.flyTo({ center: marker.getLngLat(), zoom: Math.max(map.getZoom(), 14), essential: true, duration: 900 });
      } else if (wrapper.classList.contains("preview-open") && !wrapper.matches(":hover")) {
        wrapper.classList.remove("preview-open");
        popup.remove();
      }
    }
  }, [focusedSuggestionId, mapReady, suggestions]);

  useEffect(() => {
    // Bring a fresh batch of AI picks into view once, without fighting the user's panning afterwards.
    const map = mapRef.current;
    const container = containerRef.current;
    if (!mapReady || !map || !container || !suggestionKey || focusedSuggestionId) return;
    if (fittedSuggestionsRef.current === suggestionKey) return;
    const previous = new Set(fittedSuggestionsRef.current.split("|"));
    fittedSuggestionsRef.current = suggestionKey;
    const fresh = suggestions.filter((item) => !previous.has(item.fsqPlaceId));
    const focus = fresh.length ? fresh : suggestions;
    if (focus.length === 1) {
      map.flyTo({ center: focus[0].coordinates, zoom: Math.max(map.getZoom(), 14), essential: true, duration: 900 });
      return;
    }
    const lngs = focus.map(({ coordinates: [lng] }) => lng);
    const lats = focus.map(({ coordinates: [, lat] }) => lat);
    map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], {
      padding: { top: 80, right: 60, bottom: Math.min(140, container.clientHeight / 4), left: 60 },
      maxZoom: 15,
      duration: 900,
    });
  }, [focusedSuggestionId, mapReady, suggestionKey, suggestions]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !styleReadyRef.current) return;
    const source = map.getSource(LEG_SOURCE) as import("mapbox-gl").GeoJSONSource | undefined;
    if (legs?.features.length) {
      if (source) source.setData(legs);
      else {
        map.addSource(LEG_SOURCE, { type: "geojson", data: legs });
        legLayers(theme === "dark").forEach((layer) => map.addLayer(layer));
      }
    } else if (source) {
      Object.values(LEG_LAYERS).forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); });
      map.removeSource(LEG_SOURCE);
    }
  }, [legs, mapReady, styleVersion, theme]);

  // Hover or tap a leg to see what it's for: "Louvre → Café de Flore · Walk · 12 min".
  useEffect(() => {
    const map = mapRef.current;
    const mapboxgl = mapboxRef.current;
    if (!mapReady || !map || !mapboxgl || !legs?.features.length) return;
    const popup = new mapboxgl.Popup({ closeButton: false, closeOnClick: false, className: "leg-popup", offset: 10 });
    const show = (event: import("mapbox-gl").MapMouseEvent) => {
      const properties = event.features?.[0]?.properties as Partial<LegProperties> | undefined;
      if (!properties?.title) return;
      const content = document.createElement("span");
      const title = document.createElement("strong");
      title.textContent = properties.title;
      const label = document.createElement("small");
      label.textContent = properties.label ?? "";
      content.append(title, label);
      map.getCanvas().style.cursor = "pointer";
      popup.setLngLat(event.lngLat).setDOMContent(content).addTo(map);
    };
    const hide = () => { map.getCanvas().style.cursor = ""; popup.remove(); };
    map.on("mousemove", LEG_LAYERS.hit, show);
    map.on("click", LEG_LAYERS.hit, show);
    map.on("mouseleave", LEG_LAYERS.hit, hide);
    return () => {
      map.off("mousemove", LEG_LAYERS.hit, show);
      map.off("click", LEG_LAYERS.hit, show);
      map.off("mouseleave", LEG_LAYERS.hit, hide);
      hide();
    };
  }, [legs, mapReady]);

  // Subway, tram and rail lines from the Streets data the base map already loads.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !styleReadyRef.current) return;
    const ids = Object.values(TRANSIT_LAYERS);
    if (!transitOn) {
      ids.forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); });
      return;
    }
    if (ids.every((id) => map.getLayer(id))) return;
    let source = "composite";
    const composite = map.getSource("composite") as { url?: string } | undefined;
    if (!composite?.url?.includes("mapbox.mapbox-streets-v8")) {
      source = "transit-streets";
      if (!map.getSource(source)) map.addSource(source, { type: "vector", url: "mapbox://mapbox.mapbox-streets-v8" });
    }
    // Under the base map's labels and the trip's own legs.
    const firstLabel = map.getStyle()?.layers?.find((layer) => layer.type === "symbol" && !layer.id.startsWith("trip-legs"))?.id;
    transitLayers(source, theme === "dark").forEach((layer) => { if (!map.getLayer(layer.id)) map.addLayer(layer, layer.type === "symbol" ? undefined : firstLabel); });
    if (map.getLayer(LEG_LAYERS.casing)) map.moveLayer(TRANSIT_LAYERS.stationLabels, LEG_LAYERS.casing);
  }, [mapReady, styleVersion, theme, transitOn]);

  function zoom(delta: number) {
    mapRef.current?.zoomTo(mapRef.current.getZoom() + delta);
  }

  if (mapToken) {
    return (
      <div className="real-map-wrap">
        <div className="real-map" ref={containerRef} />
        {categoryCounts.length ? <MapLegend categories={categoryCounts} numbered={numbered} unplannedCount={unplannedCount} /> : null}
        <SuggestionChip count={suggestions.length} onClear={onClearSuggestions} />
        {legs?.features.length ? <LegList legs={legs} /> : null}
        {transitOn || legs?.features.length ? <LineLegend legs={legs} transitOn={transitOn} /> : null}
        <div className="map-controls">
          <button type="button" className={`map-transit-toggle${transitOn ? " active" : ""}`} onClick={() => writeTransitLayer(!transitOn)} aria-pressed={transitOn} aria-label="Transit lines" title={transitOn ? "Hide subway and rail lines" : "Show subway and rail lines"}><TramFront size={16} /></button>
          <button type="button" onClick={() => zoom(1)} aria-label="Zoom in"><Plus size={17} /></button>
          <button type="button" onClick={() => zoom(-1)} aria-label="Zoom out"><Minus size={17} /></button>
        </div>
      </div>
    );
  }

  const positions = [
    { left: "63%", top: "60%" },
    { left: "35%", top: "24%" },
    { left: "44%", top: "50%" },
    { left: "78%", top: "36%" },
    { left: "26%", top: "76%" },
    { left: "70%", top: "18%" },
  ];
  const routePoints = [...routeCoordinates, ...(legs?.features.flatMap(({ geometry }) => geometry.coordinates) ?? [])];
  const routeLongitudes = routePoints.map(([longitude]) => longitude);
  const routeLatitudes = routePoints.map(([, latitude]) => latitude);
  const west = Math.min(...routeLongitudes);
  const east = Math.max(...routeLongitudes);
  const south = Math.min(...routeLatitudes);
  const north = Math.max(...routeLatitudes);
  const projectAxis = (value: number, min: number, max: number) => min === max ? 50
    : 12 + 70 * Math.min(1, Math.max(0, (value - min) / (max - min)));
  const projectPoint = ([longitude, latitude]: [number, number]) => [
    projectAxis(longitude, west, east), 94 - projectAxis(latitude, south, north),
  ];
  const pinPosition = (coordinates: [number, number], index: number) => {
    if (!legs?.features.length) return positions[index % positions.length];
    const [left, top] = projectPoint(coordinates);
    return { left: `${left}%`, top: `${top}%` };
  };

  return (
    <div className="demo-map" aria-label="Interactive demo map of saved places">
      <div className="demo-map-grid" />
      <div className="demo-map-water"><span>RIO TEJO</span></div>
      <div className="demo-road road-a"><span>AV. DA LIBERDADE</span></div>
      <div className="demo-road road-b" />
      <div className="demo-road road-c" />
      <div className="demo-park park-a">JARDIM<br />DA ESTRELA</div>
      <div className="demo-park park-b">GRAÇA</div>
      {legs?.features.length ? (
        <>
          <svg className="workspace-route" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true">
            {legs.features.map(({ geometry }, index) => (
              <path key={index} d={`M ${geometry.coordinates.map((point) => {
                const [x, y] = projectPoint(point);
                return `${x * 10} ${y * 7}`;
              }).join(" L ")}`} />
            ))}
          </svg>
          <LegList legs={legs} />
        </>
      ) : null}
      {places.map((place, index) => {
        return (
          <div
            className="workspace-pin"
            style={pinPosition(place.coordinates, index)}
            key={place.id}
          >
            <button
              className={placePinClass(place, selectedId)}
              onClick={() => onSelect(place.id)}
              aria-label={`Select ${place.name}, ${place.plannedDate ? `planned for ${place.plannedDate}` : "needs a day"}, ${place.category}, ${previewSubtitle(place)}`}
              type="button"
            >
              <PlacePinFace place={place} number={routeNumbers.get(place.id)} />
            </button>
            <MapPlacePreview place={place} />
          </div>
        );
      })}
      {suggestions.map((suggestion, index) => (
        <div
          className={`workspace-pin workspace-suggestion-pin${focusedSuggestionId === suggestion.fsqPlaceId ? " selected" : ""}`}
          key={`suggestion-${suggestion.fsqPlaceId}`}
          style={suggestionPositions[index % suggestionPositions.length]}
        >
          <button
            aria-label={`AI suggestion ${suggestion.label}: ${suggestion.name}`}
            className="workspace-pin-button"
            onClick={() => onFocusSuggestion?.(focusedSuggestionId === suggestion.fsqPlaceId ? null : suggestion.fsqPlaceId)}
            type="button"
          >
            {suggestion.label}
          </button>
          <span className="map-preview-card suggestion-preview-card">
            <span className="suggestion-preview-kicker">AI pick {suggestion.label}</span>
            <strong>{suggestion.name}</strong>
            <small>{suggestionMeta(suggestion)}</small>
            {suggestion.reason ? <p>{suggestion.reason}</p> : null}
            <button className="suggestion-preview-add" onClick={() => onAddSuggestion?.(suggestion)} type="button">+ {suggestionAddLabel(suggestion)}</button>
          </span>
        </div>
      ))}
      {hotels.map((hotel, index) => <div className="workspace-pin workspace-hotel-pin" style={pinPosition(hotel.coordinates, index + places.length + 2)} key={`hotel-${hotel.id}`}><button className="workspace-pin-button" aria-label={`Hotel: ${hotel.name}`} type="button" dangerouslySetInnerHTML={{ __html: categoryIconSvg("Stay", 15) }} /><MapHotelPreview hotel={hotel} /></div>)}
      <div className="map-demo-label">Map preview · {destination || "Add a Mapbox key for live tiles"}</div>
      {categoryCounts.length ? <MapLegend categories={categoryCounts} numbered={numbered} unplannedCount={unplannedCount} /> : null}
      <SuggestionChip count={suggestions.length} onClear={onClearSuggestions} />
      <div className="map-controls"><button type="button" aria-label="Zoom in"><Plus size={17} /></button><button type="button" aria-label="Zoom out"><Minus size={17} /></button><button type="button" aria-label="Find me"><LocateFixed size={17} /></button></div>
    </div>
  );
}

const suggestionPositions = [
  { left: "54%", top: "32%" },
  { left: "30%", top: "44%" },
  { left: "72%", top: "70%" },
  { left: "48%", top: "78%" },
  { left: "84%", top: "52%" },
  { left: "20%", top: "30%" },
];

function SuggestionChip({ count, onClear }: { count: number; onClear?: () => void }) {
  if (!count) return null;
  return (
    <div className="map-suggestion-chip" role="status">
      <Sparkles size={13} aria-hidden="true" />
      <span>{count} AI {count === 1 ? "pick" : "picks"} on the map</span>
      {onClear ? <button aria-label="Clear AI picks from the map" onClick={onClear} title="Clear" type="button"><X size={13} /></button> : null}
    </div>
  );
}

/** What the pin colours mean: one row per category on the map, plus stop numbers and places without a day. */
function MapLegend({ categories, numbered, unplannedCount }: { categories: { category: PlaceCategory; count: number }[]; numbered: boolean; unplannedCount: number }) {
  const rows = categories.length + (numbered ? 1 : 0) + (unplannedCount ? 1 : 0);
  return (
    <aside className={`map-legend${rows > 4 ? " two-column" : ""}`} aria-label="Map legend">
      {categories.map(({ category, count }) => (
        <span className="map-legend-row" key={category}>
          <span className={`map-legend-key category pin-${category.toLowerCase()}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: categoryIconSvg(category, 10, 2.5) }} />
          <span>{category} <small>{count}</small></span>
        </span>
      ))}
      {numbered ? <span className="map-legend-row"><span className="map-legend-key planned" aria-hidden="true">1</span><span>Stop order</span></span> : null}
      {unplannedCount ? <span className="map-legend-row"><span className="map-legend-key unplanned" aria-hidden="true" /><span>Needs a day <small>{unplannedCount}</small></span></span> : null}
    </aside>
  );
}

/** The same legs as a list, for screen readers and keyboard users who can't hover the map. */
function LegList({ legs }: { legs: LegCollection }) {
  const rows = legs.features.filter((leg, index, all) => all.findIndex((other) => other.properties.leg === leg.properties.leg) === index);
  return (
    <ol className="sr-only" aria-label="Legs between stops">
      {rows.map((leg) => <li key={leg.properties.leg}>{leg.properties.title}: {leg.properties.label}</li>)}
    </ol>
  );
}

function LineLegend({ legs, transitOn }: { legs: LegCollection | null; transitOn: boolean }) {
  const kinds = new Set(legs?.features.map((leg) => leg.properties.kind));
  const rows = [
    kinds.has("ride") ? { key: "ride", label: "Planned ride", className: "solid" } : null,
    kinds.has("walking") || kinds.has("walk") ? { key: "walk", label: "Walk", className: "dotted" } : null,
    kinds.has("cycling") ? { key: "cycle", label: "Cycle", className: "dashed" } : null,
    kinds.has("driving") ? { key: "drive", label: "Drive", className: "solid" } : null,
    kinds.has("unplanned") ? { key: "unplanned", label: "No ride planned yet", className: "dashed muted" } : null,
  ].filter((row) => row !== null);
  return (
    <aside className="map-line-legend" aria-label="Line legend">
      {rows.map((row) => <span key={row.key}><i className={`map-line-key ${row.className}`} aria-hidden="true" />{row.label}</span>)}
      {transitOn ? TRANSIT_KINDS.map((kind) => <span key={kind.label}><i className="map-line-key solid" style={{ "--line-key": kind.color } as CSSProperties} aria-hidden="true" />{kind.label}</span>) : null}
    </aside>
  );
}
