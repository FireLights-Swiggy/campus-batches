import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import type { Batch, Restaurant, Rider, Student } from '../types';

// Fix default Leaflet marker icon paths in Vite
const createBadgeIcon = (label: string, bg: string) =>
  L.divIcon({
    className: '',
    html: `<div style="display:inline-block;background:${bg};color:#ffffff;font-weight:700;font-size:11px;line-height:1.2;padding:4px 9px;border-radius:9999px;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);white-space:nowrap;">${label}</div>`,
    iconSize: [120, 26],
    iconAnchor: [60, 13],
  });

const FitBounds: React.FC<{ points: [number, number][] }> = ({ points }) => {
  const map = useMap();
  useEffect(() => {
    if (points.length > 0) {
      const bounds = L.latLngBounds(points);
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
    }
  }, [points, map]);
  return null;
};

interface RouteMapProps {
  restaurants: Restaurant[];
  students: Student[];
  riders: Rider[];
  selectedBatch: Batch | null;
}

export const RouteMap: React.FC<RouteMapProps> = ({
  restaurants,
  students,
  riders,
  selectedBatch,
}) => {
  // Unique hostels from students
  const hostels = Array.from(
    new Map(students.map((s) => [s.hostel, s])).values()
  );

  const routeCoordinates: [number, number][] = selectedBatch
    ? selectedBatch.route_stops.map((stop) => [stop.latitude, stop.longitude])
    : [];

  const allPoints: [number, number][] =
    routeCoordinates.length > 0
      ? routeCoordinates
      : [
          ...restaurants.map((r) => [r.latitude, r.longitude] as [number, number]),
          ...hostels.map((h) => [h.latitude, h.longitude] as [number, number]),
        ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
      <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-slate-900 text-sm">
            {selectedBatch
              ? `Simulated Delivery Route — Batch ${selectedBatch.id} (${selectedBatch.restaurant_name})`
              : 'IIT Patna Simulated Campus Logistics Map'}
          </h3>
          <p className="text-xs text-slate-500">
            Simulated campus coordinates (OpenStreetMap) • Not live Swiggy rider GPS
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-orange-600 inline-block" /> Restaurant
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" /> Hostel Stop
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" /> Rider
          </span>
        </div>
      </div>

      <div className="h-[380px] w-full">
        <MapContainer
          center={[25.5368, 84.8515]}
          zoom={15}
          scrollWheelZoom={false}
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitBounds points={allPoints} />

          {/* Restaurants */}
          {restaurants.map((r) => (
            <Marker
              key={r.id}
              position={[r.latitude, r.longitude]}
              icon={createBadgeIcon(`🍽️ ${r.name.split(' ')[0]}`, '#EA580C')}
            >
              <Popup>
                <div className="text-xs">
                  <p className="font-bold">{r.name}</p>
                  <p className="text-slate-500">{r.address}</p>
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Hostels */}
          {hostels.map((h) => (
            <Marker
              key={h.hostel}
              position={[h.latitude, h.longitude]}
              icon={createBadgeIcon(`🏠 ${h.hostel}`, '#059669')}
            >
              <Popup>
                <div className="text-xs">
                  <p className="font-bold">{h.hostel_name}</p>
                  <p className="text-slate-500">Campus Delivery Zone</p>
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Available Riders */}
          {riders.map((rd) => (
            <Marker
              key={rd.id}
              position={[rd.latitude, rd.longitude]}
              icon={createBadgeIcon(
                `🛵 ${rd.name.split(' ')[0]}`,
                rd.is_available ? '#2563EB' : '#64748B'
              )}
            >
              <Popup>
                <div className="text-xs">
                  <p className="font-bold">{rd.name} ({rd.id})</p>
                  <p>{rd.current_location}</p>
                  <p>Capacity: {rd.current_assigned_orders}/{rd.max_capacity}</p>
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Selected Batch Route Polyline */}
          {routeCoordinates.length > 1 && (
            <Polyline
              positions={routeCoordinates}
              pathOptions={{ color: '#EA580C', weight: 4, dashArray: '8 6' }}
            />
          )}
        </MapContainer>
      </div>

      {/* Step-by-step route sequence */}
      {selectedBatch && (
        <div className="p-4 bg-orange-50/50 border-t border-orange-100">
          <p className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-2">
            Route Sequence ({selectedBatch.estimated_route_km} km • ~{selectedBatch.estimated_duration_mins} mins)
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {selectedBatch.route_stops.map((stop, idx) => (
              <React.Fragment key={stop.stop_number}>
                <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs shadow-xs">
                  <span className="font-bold text-orange-600">
                    {stop.stop_type === 'pickup' ? 'Pickup' : `Stop ${stop.stop_number}`}:
                  </span>{' '}
                  <span className="font-semibold text-slate-900">{stop.label}</span>
                  <p className="text-[11px] text-slate-500 mt-0.5">{stop.sublabel}</p>
                </div>
                {idx < selectedBatch.route_stops.length - 1 && (
                  <span className="text-orange-500 font-bold">→</span>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
