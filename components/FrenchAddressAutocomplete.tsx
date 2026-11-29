import { useEffect, useId, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { PlaceData } from './CityAutocomplete';

/** One suggestion of the national address base (BAN), served free and without key by the Géoplateforme (IGN). */
type AddressFeature = { properties: { id: string; label: string; name: string; postcode: string; city: string; citycode: string; context?: string } };

export const ADDRESS_SEARCH_URL = 'https://data.geopf.fr/geocodage/search';

/** Address chosen in the suggestions, in the shape the listing form expects. */
export const placeFromAddress = ({ properties: address }: AddressFeature): PlaceData => ({
  cityCode: address.citycode,
  fullAddress: address.label,
  address: address.name,
  city: address.city,
  zipCode: address.postcode,
  country: 'France',
});

/**
 * Exact address of a listing, suggested from the national address base as the owner types.
 * Used when no Google Maps key is configured (the case today): it covers every French address, for free.
 */
export function FrenchAddressAutocomplete({ value, onChange, onSelect, placeholder, inputId, ariaLabel }: {
  value: string; onChange: (value: string) => void; onSelect?: (place: PlaceData) => void; placeholder?: string; inputId?: string; ariaLabel?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<string | null>(value || null);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<AddressFeature[]>([]);
  const [status, setStatus] = useState('');
  const [active, setActive] = useState(-1);

  useEffect(() => {
    setResults([]);
    setActive(-1);
    if (!open || value === selected || value.trim().length < 3) {
      setStatus(value.trim().length < 3 ? 'Saisissez au moins 3 caractères.' : '');
      return;
    }
    const controller = new AbortController();
    setStatus('Recherche des adresses…');
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: value.trim(), autocomplete: '1', limit: '6', index: 'address' });
        const response = await fetch(`${ADDRESS_SEARCH_URL}?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Unavailable');
        const data: { features?: AddressFeature[] } = await response.json();
        if (controller.signal.aborted) return;
        const features = data.features || [];
        setResults(features);
        setStatus(features.length ? '' : 'Aucune adresse trouvée. Ajoutez le numéro, la rue et la ville.');
      } catch {
        if (!controller.signal.aborted) setStatus('Suggestions indisponibles. Réessayez dans un instant.');
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [value, selected, open]);

  const choose = (feature: AddressFeature) => {
    const place = placeFromAddress(feature);
    setSelected(place.fullAddress);
    setOpen(false);
    onChange(place.fullAddress);
    onSelect?.(place);
  };

  return <div className="relative w-full h-full" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false);
  }}>
    <div className="flex gap-3 items-center h-full">
      <MapPin size={20} className="shrink-0 text-haven-red" />
      <input ref={input} id={inputId} role="combobox" aria-label={ariaLabel || 'Adresse'} aria-autocomplete="list" aria-expanded={open}
        aria-controls={`${id}-list`} aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
        autoComplete="off" value={value} placeholder={placeholder || 'Numéro, rue et ville'}
        className="w-full bg-transparent outline-none font-bold text-haven-ink placeholder:text-gray-400"
        onFocus={() => setOpen(true)}
        onChange={(event) => { setSelected(null); onChange(event.target.value); setOpen(true); }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault(); setOpen(true);
            setActive((index) => results.length ? (index + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length : -1);
          }
          if (event.key === 'Enter' && open && active >= 0 && results[active]) { event.preventDefault(); choose(results[active]); }
        }} />
    </div>
    {open && value !== selected && <div className="absolute top-full left-0 mt-4 w-full min-w-0 z-50 rounded-xl bg-white shadow-xl border border-gray-100 overflow-hidden">
      <ul id={`${id}-list`} role="listbox" aria-label="Adresses proposées">
        {results.map((feature, index) => <li key={feature.properties.id} id={`${id}-${index}`} role="option" aria-selected={index === active}
          className={`px-4 py-3 cursor-pointer text-left hover:bg-gray-50 ${index === active ? 'bg-gray-100' : ''}`}
          onMouseDown={(event) => event.preventDefault()} onClick={() => choose(feature)}>
          <span className="block font-bold text-haven-ink">{feature.properties.name}</span>
          <span className="block text-xs text-gray-500">{feature.properties.postcode} {feature.properties.city}{feature.properties.context ? ` · ${feature.properties.context}` : ''}</span>
        </li>)}
      </ul>
      {status && <p role="status" className="px-4 py-3 text-sm text-gray-500">{status}</p>}
    </div>}
  </div>;
}
