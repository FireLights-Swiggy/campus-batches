import React, { useState, useMemo } from 'react';
import {
  Layers,
  Package,
  Truck,
  Users,
  IndianRupee,
  TrendingUp,
  BarChart3,
  Map as MapIcon,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Play,
  Navigation,
} from 'lucide-react';
import { api } from '../api';
import { RouteMap } from './RouteMap';
import { AnalyticsView } from './AnalyticsView';
import type { Order, Batch, Rider, Restaurant, Student, DeliverySlot, AnalyticsData } from '../types';

interface OperationsDashboardProps {
  orders: Order[];
  batches: Batch[];
  riders: Rider[];
  restaurants: Restaurant[];
  students: Student[];
  slots: DeliverySlot[];
  analytics: AnalyticsData | null;
  onRefresh: () => Promise<void>;
}

type OpsTab = 'orders' | 'batches' | 'riders' | 'analytics';

const BATCH_STATUS_OPTIONS = [
  { value: 'ready_for_rider', label: 'Ready for Rider' },
  { value: 'rider_assigned', label: 'Rider Assigned' },
  { value: 'preparing', label: 'Restaurant Preparing' },
  { value: 'picked_up', label: 'Picked Up' },
  { value: 'dispatched', label: 'Dispatched' },
  { value: 'delivered', label: 'Delivered' },
];

export const OperationsDashboard: React.FC<OperationsDashboardProps> = ({
  orders,
  batches,
  riders,
  restaurants,
  students,
  slots,
  analytics,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<OpsTab>('orders');
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Batching engine config
  const [minBatchSize, setMinBatchSize] = useState(2);
  const [maxBatchSize, setMaxBatchSize] = useState(4);
  const [maxRouteKm, setMaxRouteKm] = useState(4.5);

  // Incoming Orders Filters
  const [filterRestaurant, setFilterRestaurant] = useState('');
  const [filterSlot, setFilterSlot] = useState('');
  const [filterHostel, setFilterHostel] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (filterRestaurant && o.restaurant_id !== filterRestaurant) return false;
      if (filterSlot && o.slot_id !== filterSlot) return false;
      if (filterHostel && o.delivery_hostel !== filterHostel) return false;
      if (filterStatus && o.batch_status !== filterStatus) return false;
      return true;
    });
  }, [orders, filterRestaurant, filterSlot, filterHostel, filterStatus]);

  const selectedBatch = useMemo(
    () => batches.find((b) => b.id === selectedBatchId) || batches[0] || null,
    [batches, selectedBatchId]
  );

  const handleGenerateBatches = async () => {
    setBusyMsg('Running deterministic batching engine...');
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await api.generateBatches({
        min_batch_size: minBatchSize,
        max_batch_size: maxBatchSize,
        max_route_distance_km: maxRouteKm,
        max_window_duration_mins: 30,
      });
      await onRefresh();
      setSuccessMsg(res.message);
      if (res.batches.length > 0) {
        setSelectedBatchId(res.batches[0].id);
        setActiveTab('batches');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Batch generation failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleAssignRider = async (batchId: string, riderId?: string) => {
    setBusyMsg(`Assigning rider to ${batchId}...`);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const updated = await api.assignRider(batchId, riderId);
      await onRefresh();
      setSuccessMsg(`Assigned ${updated.rider_name} to Batch ${batchId}.`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Rider assignment failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleStatusChange = async (batchId: string, status: string) => {
    setBusyMsg(`Updating ${batchId} status...`);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await api.updateBatchStatus(batchId, status);
      await onRefresh();
      setSuccessMsg(`Batch ${batchId} status updated to ${status.replace('_', ' ')}.`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Status update failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const kpis = analytics?.kpis;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Prototype Data Boundary Banner */}
      <div className="bg-slate-900 text-slate-100 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold">
            Live MCP: Restaurant &amp; Menu Discovery
          </span>
          <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-500/30 font-semibold">
            Simulated: Pre-Orders, Checkout, Batching, Riders &amp; Routes
          </span>
        </div>
        <span className="text-slate-400">No real Swiggy orders, payments, or rider dispatches are executed.</span>
      </div>

      {/* Header + Generate Batches Action */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
            Swiggy Campus Logistics Control Tower (Simulated)
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900">Operations Dashboard</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time sync with Student App SQLite database • Deterministic batching &amp; rider dispatch
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs">
            <Sliders className="w-3.5 h-3.5 text-slate-500" />
            <span>Size:</span>
            <input
              type="number"
              min={2}
              max={4}
              value={minBatchSize}
              onChange={(e) => setMinBatchSize(Number(e.target.value))}
              className="w-10 bg-white border border-slate-200 rounded px-1 py-0.5 text-center font-bold"
              title="Min batch size"
            />
            <span>–</span>
            <input
              type="number"
              min={2}
              max={6}
              value={maxBatchSize}
              onChange={(e) => setMaxBatchSize(Number(e.target.value))}
              className="w-10 bg-white border border-slate-200 rounded px-1 py-0.5 text-center font-bold"
              title="Max batch size"
            />
            <span className="ml-1">Max km:</span>
            <input
              type="number"
              step={0.5}
              min={1}
              max={15}
              value={maxRouteKm}
              onChange={(e) => setMaxRouteKm(Number(e.target.value))}
              className="w-12 bg-white border border-slate-200 rounded px-1 py-0.5 text-center font-bold"
              title="Max route distance (km)"
            />
          </div>

          <button
            onClick={handleGenerateBatches}
            disabled={!!busyMsg}
            className="swiggy-gradient text-white font-bold text-sm px-5 py-2.5 rounded-xl shadow-md hover:opacity-95 transition-opacity flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-4 h-4 fill-white" />
            <span>{busyMsg ? 'Processing...' : 'Generate Batches'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Alerts */}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {successMsg}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Pre-Orders',
            value: kpis?.total_pre_orders ?? orders.length,
            sub: `${kpis?.orders_awaiting_batching ?? 0} awaiting batching`,
            icon: Package,
            color: 'text-orange-600 bg-orange-50',
          },
          {
            label: 'Active Batches',
            value: kpis?.active_batches ?? batches.length,
            sub: `${kpis?.orders_successfully_batched ?? 0} orders batched (avg ${kpis?.avg_orders_per_batch ?? 0})`,
            icon: Layers,
            color: 'text-blue-600 bg-blue-50',
          },
          {
            label: 'Available Riders',
            value: kpis?.available_delivery_partners ?? riders.filter((r) => r.is_available).length,
            sub: `${riders.length} total campus partners`,
            icon: Users,
            color: 'text-purple-600 bg-purple-50',
          },
          {
            label: 'Simulated Savings',
            value: `₹${kpis?.student_delivery_savings ?? 0}`,
            sub: `Ops cost saved: ₹${kpis?.estimated_delivery_cost_savings ?? 0}`,
            icon: IndianRupee,
            color: 'text-emerald-600 bg-emerald-50',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-500">{kpi.label}</span>
                <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${kpi.color}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-extrabold text-slate-900">{kpi.value}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{kpi.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Ops Sub-Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'orders', label: `Incoming Orders (${orders.length})`, icon: Package },
          { id: 'batches', label: `Batch Management & Map (${batches.length})`, icon: MapIcon },
          { id: 'riders', label: `Delivery Partners (${riders.length})`, icon: Truck },
          { id: 'analytics', label: 'Analytics & Savings', icon: BarChart3 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as OpsTab)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: INCOMING ORDERS TABLE */}
      {activeTab === 'orders' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap gap-3 items-center justify-between">
            <h3 className="font-bold text-slate-900">Incoming Student Pre-Orders</h3>
            <div className="flex flex-wrap gap-2 text-xs">
              <select
                value={filterRestaurant}
                onChange={(e) => setFilterRestaurant(e.target.value)}
                className="border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
              >
                <option value="">All Restaurants</option>
                {restaurants.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
              <select
                value={filterSlot}
                onChange={(e) => setFilterSlot(e.target.value)}
                className="border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
              >
                <option value="">All Windows</option>
                {slots.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
              <select
                value={filterHostel}
                onChange={(e) => setFilterHostel(e.target.value)}
                className="border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
              >
                <option value="">All Hostels</option>
                <option value="Hostel 1">Hostel 1</option>
                <option value="Hostel 2">Hostel 2</option>
                <option value="Hostel 3">Hostel 3</option>
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
              >
                <option value="">All Batch Statuses</option>
                <option value="awaiting_batch">Awaiting Batch</option>
                <option value="batched">Batched</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Order ID</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Restaurant</th>
                  <th className="px-4 py-3">Destination</th>
                  <th className="px-4 py-3">Window / Cutoff</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Prep</th>
                  <th className="px-4 py-3">Batch Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-orange-50/30">
                    <td className="px-4 py-3 font-bold text-slate-900">{o.id}</td>
                    <td className="px-4 py-3">{o.student_name}</td>
                    <td className="px-4 py-3 font-medium">{o.restaurant_name}</td>
                    <td className="px-4 py-3">{o.delivery_hostel}</td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-slate-800 block">{o.slot_label}</span>
                      <span className="text-[11px] text-slate-500">Cutoff {o.cutoff_label}</span>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <span className="text-xs text-slate-600">
                        {o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{o.prep_time_mins}m</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold ${
                          o.batch_status === 'batched'
                            ? 'bg-emerald-100 text-emerald-800'
                            : o.batch_status === 'cancelled'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {o.batch_status === 'batched' ? `Batched (${o.batch_id})` : o.batch_status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: BATCH MANAGEMENT & ROUTE MAP */}
      {activeTab === 'batches' && (
        <div className="space-y-6">
          {batches.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
              <Layers className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-bold text-slate-700">No batches formed yet.</p>
              <p className="text-xs text-slate-500">
                Click &ldquo;Generate Batches&rdquo; above to group compatible confirmed pre-orders.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Batch Cards */}
              <div className="lg:col-span-5 space-y-4">
                {batches.map((b) => {
                  const isSelected = selectedBatch?.id === b.id;
                  return (
                    <div
                      key={b.id}
                      onClick={() => setSelectedBatchId(b.id)}
                      className={`bg-white rounded-2xl border-2 p-5 shadow-sm transition-all cursor-pointer ${
                        isSelected ? 'border-orange-500 ring-2 ring-orange-100' : 'border-slate-200 hover:border-orange-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div>
                          <span className="text-xs font-extrabold text-orange-600 uppercase tracking-wider">
                            BATCH #{b.id}
                          </span>
                          <h3 className="text-lg font-extrabold text-slate-900">{b.restaurant_name}</h3>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-800">
                          {b.total_orders} Orders
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 space-y-1.5 mb-4">
                        <p>
                          <strong>Delivery Window:</strong> {b.slot_label} (Cutoff {b.cutoff_label})
                        </p>
                        <p>
                          <strong>Destinations:</strong> {b.destinations.join(' • ')}
                        </p>
                        <p>
                          <strong>Route:</strong> {b.estimated_route_km} km (~{b.estimated_duration_mins} mins)
                        </p>
                        <p>
                          <strong>Orders:</strong> {b.orders.map((o) => o.id).join(', ')}
                        </p>
                      </div>

                      {/* Rider Assignment */}
                      <div
                        className="pt-3 border-t border-slate-100 space-y-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-700">
                            Rider:{' '}
                            <strong className={b.rider_name ? 'text-emerald-700' : 'text-amber-600'}>
                              {b.rider_name || 'Unassigned'}
                            </strong>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={b.rider_id || ''}
                              onChange={(e) => e.target.value && handleAssignRider(b.id, e.target.value)}
                              className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white"
                            >
                              <option value="">Select rider...</option>
                              {riders
                                .filter((r) => r.is_available)
                                .map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.name} ({r.current_assigned_orders}/{r.max_capacity})
                                  </option>
                                ))}
                            </select>
                            <button
                              onClick={() => handleAssignRider(b.id)}
                              className="px-2.5 py-1 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 cursor-pointer"
                              title="Auto-assign nearest available rider"
                            >
                              Auto-Assign
                            </button>
                          </div>
                        </div>

                        {/* Status Update */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-700">Batch Status:</span>
                          <select
                            value={b.status}
                            onChange={(e) => handleStatusChange(b.id, e.target.value)}
                            className="text-xs font-bold border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 text-slate-900 cursor-pointer"
                          >
                            {BATCH_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Leaflet Campus Route Visualization */}
              <div className="lg:col-span-7">
                <RouteMap
                  restaurants={restaurants}
                  students={students}
                  riders={riders}
                  selectedBatch={selectedBatch}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DELIVERY PARTNERS */}
      {activeTab === 'riders' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {riders.map((r) => (
            <div key={r.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-400">{r.id}</span>
                  <h3 className="text-lg font-extrabold text-slate-900">{r.name}</h3>
                  <p className="text-xs text-slate-500">{r.vehicle_type} • ★ {r.rating}</p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                    r.is_available ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {r.is_available ? 'Available' : 'Busy / Break'}
                </span>
              </div>
              <div className="text-xs text-slate-600 space-y-1">
                <p className="flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5 text-orange-500" /> {r.current_location}
                </p>
                <p>
                  <strong>Capacity:</strong> {r.current_assigned_orders} / {r.max_capacity} orders
                </p>
                <p>
                  <strong>Assigned Batches:</strong>{' '}
                  {r.assigned_batch_ids.length > 0 ? r.assigned_batch_ids.join(', ') : 'None'}
                </p>
                <p>
                  <strong>Est. Route Distance:</strong> {r.estimated_route_km} km
                </p>
              </div>
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-orange-600 h-full transition-all"
                  style={{ width: `${Math.min(100, (r.current_assigned_orders / r.max_capacity) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 4: ANALYTICS */}
      {activeTab === 'analytics' && <AnalyticsView analytics={analytics} />}
    </div>
  );
};
