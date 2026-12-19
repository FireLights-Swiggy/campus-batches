import React, { useState, useEffect, useMemo } from 'react';
import {
  MapPin,
  Search,
  Clock,
  Star,
  Plus,
  Minus,
  ShoppingBag,
  CheckCircle2,
  ArrowLeft,
  Sparkles,
  Home,
  Compass,
  Receipt,
  User,
  Leaf,
  Flame,
  IndianRupee,
  ChevronRight,
  AlertCircle,
  Truck,
  Package,
} from 'lucide-react';
import { api } from '../api';
import type { Student, Restaurant, MenuItem, DeliverySlot, Order, PricingQuote } from '../types';

interface StudentAppProps {
  students: Student[];
  slots: DeliverySlot[];
  restaurants: Restaurant[];
  orders: Order[];
  onOrderCreated: () => Promise<void>;
}

type StudentTab = 'home' | 'explore' | 'orders' | 'profile';
type FlowStep = 'browse' | 'menu' | 'checkout' | 'tracking';

const TRACKING_STEPS = [
  { key: 'order_confirmed', label: 'Order Confirmed' },
  { key: 'batch_formation', label: 'Batch Formation' },
  { key: 'restaurant_preparing', label: 'Restaurant Preparing' },
  { key: 'rider_assigned', label: 'Rider Assigned' },
  { key: 'picked_up', label: 'Picked Up' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

const CATEGORIES = [
  { name: 'All', emoji: '🍽️' },
  { name: 'North Indian', emoji: '🍛' },
  { name: 'South Indian', emoji: '🥞' },
  { name: 'Pizza', emoji: '🍕' },
  { name: 'Biryani', emoji: '🍚' },
];

export const StudentApp: React.FC<StudentAppProps> = ({
  students,
  slots,
  restaurants,
  orders,
  onOrderCreated,
}) => {
  const [activeTab, setActiveTab] = useState<StudentTab>('home');
  const [flowStep, setFlowStep] = useState<FlowStep>('browse');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('STU-A');
  const [selectedSlotId, setSelectedSlotId] = useState<string>('SLOT-1930');
  const [selectedRestaurant, setSelectedRestaurant] = useState<Restaurant | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [quote, setQuote] = useState<PricingQuote | null>(null);

  // Filters for Explore
  const [searchQuery, setSearchQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [nonVegOnly, setNonVegOnly] = useState(false);
  const [budgetOnly, setBudgetOnly] = useState(false);
  const [selectedCuisine, setSelectedCuisine] = useState('All');
  const [minRating, setMinRating] = useState<number>(0);

  const activeStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || students[0],
    [students, selectedStudentId]
  );

  const selectedSlot = useMemo(
    () => slots.find((s) => s.id === selectedSlotId) || slots[0],
    [slots, selectedSlotId]
  );

  const studentOrders = useMemo(
    () => orders.filter((o) => o.student_id === selectedStudentId),
    [orders, selectedStudentId]
  );

  const totalSavedByStudent = useMemo(
    () => studentOrders.reduce((acc, o) => acc + (o.batch_status !== 'cancelled' ? o.discount_amount : 0), 0),
    [studentOrders]
  );

  const filteredRestaurants = useMemo(() => {
    return restaurants.filter((r) => {
      if (vegOnly && !r.is_pure_veg) return false;
      if (nonVegOnly && r.is_pure_veg) return false;
      if (budgetOnly && !r.is_budget_friendly) return false;
      if (minRating > 0 && (r.rating == null || r.rating < minRating)) return false;
      if (selectedCuisine !== 'All' && !r.cuisine.toLowerCase().includes(selectedCuisine.toLowerCase())) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (!r.name.toLowerCase().includes(q) && !r.cuisine.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [restaurants, vegOnly, nonVegOnly, budgetOnly, minRating, selectedCuisine, searchQuery]);

  const cartItemsList = useMemo(() => {
    return menuItems
      .filter((item) => (cart[item.id] || 0) > 0)
      .map((item) => ({ item, quantity: cart[item.id] }));
  }, [menuItems, cart]);

  const cartCount = useMemo(
    () => Object.values(cart).reduce((sum, qty) => sum + qty, 0),
    [cart]
  );

  const cartSubtotal = useMemo(
    () => cartItemsList.reduce((sum, { item, quantity }) => sum + item.price * quantity, 0),
    [cartItemsList]
  );

  useEffect(() => {
    if (flowStep === 'checkout' && cartSubtotal > 0 && selectedSlotId) {
      api
        .getPricingQuote({ food_subtotal: cartSubtotal, slot_id: selectedSlotId })
        .then(setQuote)
        .catch(() => setQuote(null));
    }
  }, [flowStep, cartSubtotal, selectedSlotId]);

  // Keep activeOrder synced if orders refresh
  useEffect(() => {
    if (activeOrder) {
      const updated = orders.find((o) => o.id === activeOrder.id);
      if (updated) setActiveOrder(updated);
    }
  }, [orders, activeOrder]);

  const openRestaurantMenu = async (rest: Restaurant) => {
    setErrorMsg(null);
    setSelectedRestaurant(rest);
    setCart({});
    setConsentAccepted(false);
    setMenuLoading(true);
    setFlowStep('menu');
    try {
      const data = await api.getRestaurantMenu(rest.id);
      setMenuItems(data.items);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load menu');
    } finally {
      setMenuLoading(false);
    }
  };

  const updateCart = (itemId: string, delta: number) => {
    setCart((prev) => {
      const next = (prev[itemId] || 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: next };
    });
  };

  const handleConfirmOrder = async () => {
    if (!selectedRestaurant || !selectedSlot || cartItemsList.length === 0) return;
    if (!consentAccepted) {
      setErrorMsg('Please agree to receive your order within the selected scheduled delivery window.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const created = await api.createOrder({
        student_id: selectedStudentId,
        restaurant_id: selectedRestaurant.id,
        slot_id: selectedSlot.id,
        items: cartItemsList.map(({ item, quantity }) => ({ item_id: item.id, quantity })),
        consent_accepted: true,
      });
      await onOrderCreated();
      setActiveOrder(created);
      setCart({});
      setFlowStep('tracking');
      setActiveTab('orders');
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not place pre-order');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      await api.cancelOrder(orderId);
      await onOrderCreated();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to cancel order');
    }
  };

  // Render Menu Screen
  if (flowStep === 'menu' && selectedRestaurant) {
    const categories = Array.from(new Set(menuItems.map((m) => m.category)));
    return (
      <div className="max-w-5xl mx-auto px-4 py-6 pb-28">
        <button
          onClick={() => setFlowStep('browse')}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-orange-600 mb-4 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Restaurants
        </button>

        {/* Restaurant Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden mb-6">
          <div className="h-44 sm:h-56 relative bg-slate-800">
            {selectedRestaurant.image_url ? (
              <img
                src={selectedRestaurant.image_url}
                alt={selectedRestaurant.name}
                className="w-full h-full object-cover"
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
            <div className="absolute bottom-4 left-5 right-5 text-white flex flex-wrap items-end justify-between gap-3">
              <div>
                <span
                  className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wide mb-1.5 ${
                    selectedRestaurant.data_source === 'swiggy_mcp' ? 'bg-emerald-600' : 'bg-orange-500'
                  }`}
                >
                  {selectedRestaurant.data_source === 'swiggy_mcp'
                    ? 'Live Swiggy Food MCP'
                    : 'Simulated Fallback Data'}
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold">{selectedRestaurant.name}</h2>
                <p className="text-sm text-slate-200">
                  {selectedRestaurant.cuisine}
                  {selectedRestaurant.address ? ` • ${selectedRestaurant.address}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3 bg-white/15 backdrop-blur-md px-3.5 py-2 rounded-xl text-sm">
                {selectedRestaurant.rating != null && (
                  <span className="flex items-center gap-1 font-bold">
                    <Star className="w-4 h-4 fill-amber-400 text-amber-400" /> {selectedRestaurant.rating}
                  </span>
                )}
                {selectedRestaurant.rating != null && selectedRestaurant.prep_time_mins != null && <span>•</span>}
                {selectedRestaurant.prep_time_mins != null && (
                  <span>{selectedRestaurant.prep_time_mins} min prep</span>
                )}
                {selectedRestaurant.availability_status && (
                  <>
                    <span>•</span>
                    <span className="font-semibold text-emerald-300">{selectedRestaurant.availability_status}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Selected Slot Banner */}
          {selectedSlot && (
            <div className="bg-orange-50 px-5 py-3 border-t border-orange-100 flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2 text-orange-900">
                <Clock className="w-4 h-4 text-orange-600" />
                <span>
                  Delivery Window: <strong>{selectedSlot.label}</strong> (Order cutoff: {selectedSlot.cutoff_label})
                </span>
              </div>
              <span className="text-emerald-700 font-semibold">
                Batch Delivery Fee: ₹{selectedSlot.base_batch_fee} (Save ₹{selectedSlot.potential_savings})
              </span>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
          </div>
        )}

        {menuLoading ? (
          <div className="text-center py-12 text-slate-500">Loading menu items...</div>
        ) : (
          <div className="space-y-8">
            {categories.map((cat) => (
              <div key={cat}>
                <h3 className="text-lg font-bold text-slate-900 mb-3">{cat}</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {menuItems
                    .filter((m) => m.category === cat)
                    .map((item) => {
                      const qty = cart[item.id] || 0;
                      return (
                        <div
                          key={item.id}
                          className="bg-white rounded-2xl border border-slate-200 p-4 flex gap-4 justify-between shadow-sm hover:shadow-md transition-shadow"
                        >
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span
                                className={`w-4 h-4 rounded-sm border-2 flex items-center justify-center ${
                                  item.is_veg ? 'border-emerald-600' : 'border-red-600'
                                }`}
                              >
                                <span
                                  className={`w-2 h-2 rounded-full ${
                                    item.is_veg ? 'bg-emerald-600' : 'bg-red-600'
                                  }`}
                                />
                              </span>
                              {item.is_bestseller && (
                                <span className="text-[11px] font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-full">
                                  Bestseller
                                </span>
                              )}
                            </div>
                            <h4 className="font-bold text-slate-900">{item.name}</h4>
                            <p className="text-sm font-bold text-slate-800 mt-0.5">₹{item.price}</p>
                            <p className="text-xs text-slate-500 mt-1.5 line-clamp-2">{item.description}</p>
                          </div>

                          <div className="flex flex-col items-center justify-between shrink-0">
                            {item.image_url ? (
                              <img
                                src={item.image_url}
                                alt={item.name}
                                className="w-24 h-24 rounded-xl object-cover bg-slate-100"
                              />
                            ) : (
                              <div className="w-24 h-24 rounded-xl bg-orange-50 border border-orange-100 flex items-center justify-center text-orange-400 text-xs font-semibold">
                                No image
                              </div>
                            )}
                            <div className="-mt-3 relative z-10">
                              {qty === 0 ? (
                                <button
                                  onClick={() => updateCart(item.id, 1)}
                                  className="px-5 py-1.5 rounded-xl bg-white border border-orange-500 text-orange-600 font-bold text-xs shadow-sm hover:bg-orange-50 cursor-pointer"
                                >
                                  ADD
                                </button>
                              ) : (
                                <div className="flex items-center gap-2 bg-orange-600 text-white rounded-xl px-2.5 py-1 shadow-sm">
                                  <button onClick={() => updateCart(item.id, -1)} className="cursor-pointer">
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="text-xs font-bold min-w-[14px] text-center">{qty}</span>
                                  <button onClick={() => updateCart(item.id, 1)} className="cursor-pointer">
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Persistent Cart Summary Bar */}
        {cartCount > 0 && (
          <div className="fixed bottom-4 left-4 right-4 max-w-4xl mx-auto z-30">
            <div className="swiggy-gradient text-white rounded-2xl px-5 py-3.5 shadow-xl flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold">
                  {cartCount} item{cartCount > 1 ? 's' : ''} • ₹{cartSubtotal.toFixed(0)}
                </p>
                <p className="text-xs text-orange-100">
                  Simulated Campus Batch pricing • Save ₹{selectedSlot?.potential_savings || 25} on delivery
                </p>
              </div>
              <button
                onClick={() => setFlowStep('checkout')}
                className="bg-white text-orange-600 font-bold text-sm px-5 py-2.5 rounded-xl shadow hover:bg-orange-50 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <span>Proceed to Checkout</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Render Checkout Screen
  if (flowStep === 'checkout' && selectedRestaurant) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-6">
        <button
          onClick={() => setFlowStep('menu')}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-orange-600 mb-4 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Menu
        </button>

        <h2 className="text-2xl font-extrabold text-slate-900 mb-1">Pre-Order Checkout</h2>
        <p className="text-sm text-slate-500 mb-6">
          Simulated checkout for competition prototype — no real payment or Swiggy order is initiated.
        </p>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-5">
            {/* Delivery Details & Window */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h3 className="font-bold text-slate-900 mb-3 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-orange-600" /> Delivery Student &amp; Window
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-xs text-slate-500">Delivering To</p>
                  <p className="font-bold text-slate-900">{activeStudent?.display_label}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{activeStudent?.hostel_name}</p>
                </div>
                <div className="p-3 rounded-xl bg-orange-50 border border-orange-100">
                  <p className="text-xs text-orange-700 font-medium">Scheduled Arrival Window</p>
                  <p className="font-bold text-slate-900">{selectedSlot?.label}</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Order cutoff: <strong>{selectedSlot?.cutoff_label}</strong> • Est. arrival {selectedSlot?.arrival_range}
                  </p>
                </div>
              </div>
              <div className="mt-3">
                <label className="text-xs font-semibold text-slate-600 block mb-1.5">
                  Change Delivery Window (optional)
                </label>
                <div className="flex flex-wrap gap-2">
                  {slots.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setSelectedSlotId(s.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        selectedSlotId === s.id
                          ? 'bg-orange-600 text-white border-orange-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-orange-300'
                      }`}
                    >
                      {s.label} (Cutoff {s.cutoff_label})
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Selected Items */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h3 className="font-bold text-slate-900 mb-3">
                Items from {selectedRestaurant.name}
              </h3>
              <div className="divide-y divide-slate-100">
                {cartItemsList.map(({ item, quantity }) => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-3.5 h-3.5 rounded-sm border-2 flex items-center justify-center ${
                          item.is_veg ? 'border-emerald-600' : 'border-red-600'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            item.is_veg ? 'bg-emerald-600' : 'bg-red-600'
                          }`}
                        />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-500">₹{item.price} × {quantity}</p>
                      </div>
                    </div>
                    <p className="text-sm font-bold text-slate-900">₹{(item.price * quantity).toFixed(2)}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Consent */}
            <label className="bg-white rounded-2xl border border-orange-200 p-4 flex items-start gap-3 cursor-pointer shadow-sm">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-1 w-4 h-4 accent-orange-600 cursor-pointer"
              />
              <span className="text-sm text-slate-800 font-medium">
                I agree to receive my order within the selected scheduled delivery window ({selectedSlot?.label}).
                <span className="block text-xs text-slate-500 mt-0.5 font-normal">
                  Your order is confirmed immediately and will be grouped at the {selectedSlot?.cutoff_label} cutoff (or fulfilled individually if no batch forms).
                </span>
              </span>
            </label>
          </div>

          {/* Bill Breakdown & Savings Comparison */}
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h3 className="font-bold text-slate-900 mb-3">Bill Details (Simulated)</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Food Subtotal</span>
                  <span>₹{quote ? quote.food_subtotal.toFixed(2) : cartSubtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Packaging Charges</span>
                  <span>₹{quote ? quote.packaging_fee.toFixed(2) : '15.00'}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>GST (5%)</span>
                  <span>₹{quote ? quote.taxes.toFixed(2) : (cartSubtotal * 0.05).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Regular Delivery Fee</span>
                  <span className="line-through text-slate-400">
                    ₹{quote ? quote.regular_delivery_fee.toFixed(2) : '35.00'}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Campus Batch Delivery Fee</span>
                  <span>₹{quote ? quote.batch_delivery_fee.toFixed(2) : '10.00'}</span>
                </div>
                <div className="border-t border-slate-200 pt-2.5 mt-2 flex justify-between text-base font-extrabold text-slate-900">
                  <span>Final Payable</span>
                  <span>₹{quote ? quote.total_with_batch.toFixed(2) : (cartSubtotal + 25).toFixed(2)}</span>
                </div>
              </div>

              {/* Savings Comparison Box */}
              <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <p className="text-xs font-bold text-emerald-800 uppercase tracking-wide">
                  Campus Batch Savings
                </p>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="text-xs text-emerald-700">
                    Regular total: ₹{quote ? quote.total_without_batch.toFixed(0) : (cartSubtotal + 50).toFixed(0)}
                  </span>
                  <span className="text-base font-extrabold text-emerald-700">
                    You Save ₹{quote ? quote.delivery_savings.toFixed(0) : '25'}!
                  </span>
                </div>
                {quote?.pricing_rule_note && (
                  <p className="text-[11px] text-emerald-700/90 mt-1.5">{quote.pricing_rule_note}</p>
                )}
              </div>

              <button
                onClick={handleConfirmOrder}
                disabled={submitting || !consentAccepted}
                className="mt-5 w-full py-3 rounded-xl swiggy-gradient text-white font-bold text-sm shadow-md hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Confirming Pre-Order...' : 'Confirm Scheduled Pre-Order'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Main Tabbed Student Experience
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      {/* Top Student Context & Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Campus Location: IIT Patna</p>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900">Active Demo Student:</span>
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="text-sm font-bold text-orange-600 bg-orange-50 border border-orange-200 rounded-lg px-2.5 py-1 focus:outline-none cursor-pointer"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.display_label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Navigation: Home, Explore, My Orders, Profile */}
        <nav className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
          {[
            { id: 'home', label: 'Home', icon: Home },
            { id: 'explore', label: 'Explore', icon: Compass },
            { id: 'orders', label: `My Orders (${studentOrders.length})`, icon: Receipt },
            { id: 'profile', label: 'Profile', icon: User },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id as StudentTab);
                  setFlowStep('browse');
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-orange-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-orange-50 hover:text-orange-700'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* TAB 1: HOME */}
      {activeTab === 'home' && (
        <div className="space-y-8">
          {/* Hero Banner */}
          <div className="swiggy-gradient rounded-3xl p-6 sm:p-8 text-white shadow-lg grid grid-cols-1 lg:grid-cols-3 gap-6 items-center">
            <div className="lg:col-span-2 space-y-3">
              <div className="inline-flex items-center gap-1.5 bg-white/20 backdrop-blur-sm px-3 py-1 rounded-full text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Good evening, {activeStudent?.name.split(' ')[0]}! • IIT Patna</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                Your dinner, delivered smarter.
              </h1>
              <p className="text-orange-50 text-sm sm:text-base max-w-xl">
                Pre-order your favourite food and save on delivery when your order joins a campus delivery batch.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <button
                  onClick={() => setActiveTab('explore')}
                  className="bg-white text-orange-600 font-bold text-sm px-5 py-2.5 rounded-xl shadow hover:bg-orange-50 transition-colors cursor-pointer"
                >
                  Browse Restaurants
                </button>
                <button
                  onClick={() => setActiveTab('orders')}
                  className="bg-orange-700/50 border border-white/30 text-white font-semibold text-sm px-5 py-2.5 rounded-xl hover:bg-orange-700/70 transition-colors cursor-pointer"
                >
                  Track My Orders ({studentOrders.length})
                </button>
              </div>
            </div>

            {/* Illustrative Savings Card */}
            <div className="bg-white text-slate-900 rounded-2xl p-5 shadow-md">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
                  Illustrative Savings
                </span>
                <span className="text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">
                  Simulated Prices
                </span>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-slate-500">
                  <span>Regular delivery fee</span>
                  <span className="line-through font-semibold">₹35</span>
                </div>
                <div className="flex justify-between text-slate-800 font-semibold">
                  <span>Campus Batch delivery fee</span>
                  <span className="text-orange-600 font-bold">₹10</span>
                </div>
                <div className="border-t border-slate-100 pt-2 flex justify-between items-center">
                  <span className="font-bold text-slate-900">Student savings</span>
                  <span className="text-xl font-extrabold text-emerald-600">₹25 / order</span>
                </div>
              </div>
            </div>
          </div>

          {/* Search & Food Categories */}
          <div className="flex flex-col sm:flex-row gap-4 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search restaurants or cuisines (e.g. Biryani, Dosa)..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setActiveTab('explore');
                }}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:border-orange-400"
              />
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {CATEGORIES.map((c) => (
                <button
                  key={c.name}
                  onClick={() => {
                    setSelectedCuisine(c.name);
                    setActiveTab('explore');
                  }}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                    selectedCuisine === c.name
                      ? 'bg-orange-600 text-white border-orange-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-orange-300'
                  }`}
                >
                  <span>{c.emoji}</span>
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Screen 2: Today's Scheduled Delivery Windows */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  1. Select Tonight&apos;s Arrival Window
                </h2>
                <p className="text-xs text-slate-500">
                  Choose when you want your food to arrive. Place your order before the ordering cutoff.
                </p>
              </div>
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                Your total simulated savings: ₹{totalSavedByStudent.toFixed(0)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {slots.map((slot) => {
                const isSelected = selectedSlotId === slot.id;
                return (
                  <button
                    key={slot.id}
                    onClick={() => setSelectedSlotId(slot.id)}
                    className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-orange-500 bg-orange-50/60 shadow-md'
                        : 'border-slate-200 bg-white hover:border-orange-200'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-orange-600">
                        Arrival Window
                      </span>
                      {isSelected && <CheckCircle2 className="w-4 h-4 text-orange-600" />}
                    </div>
                    <p className="text-base font-extrabold text-slate-900">{slot.label}</p>
                    <p className="text-xs text-slate-600 mt-1">
                      Order cutoff: <strong className="text-slate-900">{slot.cutoff_label}</strong>
                    </p>
                    <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900">Fee: ₹{slot.base_batch_fee}</span>
                      <span className="text-emerald-700 font-bold">Save ₹{slot.potential_savings}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{slot.current_orders} orders in window</span>
                      <span>{slot.remaining_capacity} spots left</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Popular Restaurants */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xl font-extrabold text-slate-900">2. Popular Campus Restaurants</h2>
              <button
                onClick={() => setActiveTab('explore')}
                className="text-sm font-bold text-orange-600 hover:underline cursor-pointer"
              >
                View all &amp; filters →
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {restaurants.map((rest) => (
                <div
                  key={rest.id}
                  onClick={() => openRestaurantMenu(rest)}
                  className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-all cursor-pointer group"
                >
                  <div className="h-44 relative overflow-hidden bg-slate-100">
                    {rest.image_url ? (
                      <img
                        src={rest.image_url}
                        alt={rest.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                        No image returned
                      </div>
                    )}
                    {rest.prep_time_mins != null && (
                      <div className="absolute top-3 left-3 bg-white/95 backdrop-blur-sm px-2.5 py-1 rounded-lg text-xs font-bold text-slate-800 shadow-sm">
                        {rest.prep_time_mins} mins
                      </div>
                    )}
                    <div
                      className={`absolute top-3 right-3 px-2.5 py-1 rounded-lg text-[10px] font-bold text-white shadow-sm ${
                        rest.data_source === 'swiggy_mcp' ? 'bg-emerald-600' : 'bg-slate-700'
                      }`}
                    >
                      {rest.data_source === 'swiggy_mcp' ? 'Live Swiggy MCP' : 'Simulated'}
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-slate-900 text-lg truncate">{rest.name}</h3>
                      {rest.rating != null && (
                        <span className="inline-flex items-center gap-1 bg-emerald-600 text-white text-xs font-bold px-2 py-0.5 rounded-lg shrink-0">
                          <Star className="w-3 h-3 fill-white" /> {rest.rating}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">{rest.cuisine}</p>
                    <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                      <span className="text-slate-600 font-medium">
                        {rest.cost_for_two || (rest.price_for_one ? `₹${rest.price_for_one} for one` : '')}
                        {rest.availability_status ? ` • ${rest.availability_status}` : ''}
                      </span>
                      <span className="text-orange-600 font-bold">Order for {selectedSlot?.label} →</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EXPLORE (Restaurant Discovery) */}
      {activeTab === 'explore' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
            <div className="flex flex-wrap gap-3 items-center justify-between">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search by restaurant name or cuisine..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-orange-400"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    setVegOnly(!vegOnly);
                    if (!vegOnly) setNonVegOnly(false);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                    vegOnly ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  <Leaf className="w-3.5 h-3.5" /> Vegetarian
                </button>
                <button
                  onClick={() => {
                    setNonVegOnly(!nonVegOnly);
                    if (!nonVegOnly) setVegOnly(false);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                    nonVegOnly ? 'bg-red-600 text-white border-red-600' : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" /> Non-Veg
                </button>
                <button
                  onClick={() => setBudgetOnly(!budgetOnly)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                    budgetOnly ? 'bg-orange-600 text-white border-orange-600' : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  <IndianRupee className="w-3.5 h-3.5" /> Budget-Friendly
                </button>
                <select
                  value={selectedCuisine}
                  onChange={(e) => setSelectedCuisine(e.target.value)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-700 cursor-pointer"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.name} value={c.name}>
                      Cuisine: {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={minRating}
                  onChange={(e) => setMinRating(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-700 cursor-pointer"
                >
                  <option value={0}>Any Rating</option>
                  <option value={4.4}>Rating 4.4+</option>
                  <option value={4.5}>Rating 4.5+</option>
                </select>
              </div>
            </div>
          </div>

          {filteredRestaurants.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
              No restaurants match the selected filters. Try clearing some filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {filteredRestaurants.map((rest) => (
                <div
                  key={rest.id}
                  onClick={() => openRestaurantMenu(rest)}
                  className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-all cursor-pointer"
                >
                  <div className="relative h-44 bg-slate-100">
                    {rest.image_url ? (
                      <img src={rest.image_url} alt={rest.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                        No image returned
                      </div>
                    )}
                    <span
                      className={`absolute top-3 right-3 px-2.5 py-1 rounded-lg text-[10px] font-bold text-white shadow-sm ${
                        rest.data_source === 'swiggy_mcp' ? 'bg-emerald-600' : 'bg-slate-700'
                      }`}
                    >
                      {rest.data_source === 'swiggy_mcp' ? 'Live Swiggy MCP' : 'Simulated'}
                    </span>
                  </div>
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-slate-900 text-lg truncate">{rest.name}</h3>
                      {rest.rating != null && (
                        <span className="inline-flex items-center gap-1 bg-emerald-600 text-white text-xs font-bold px-2 py-0.5 rounded-lg shrink-0">
                          <Star className="w-3 h-3 fill-white" /> {rest.rating}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">{rest.cuisine}</p>
                    <p className="text-xs text-slate-600 mt-2">
                      {rest.prep_time_mins != null ? `Prep: ${rest.prep_time_mins} mins` : ''}
                      {rest.cost_for_two ? ` • ${rest.cost_for_two}` : ''}
                      {rest.availability_status ? ` • ${rest.availability_status}` : ''}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {rest.available_slots.slice(0, 2).map((s) => (
                        <span
                          key={s}
                          className="text-[11px] bg-orange-50 text-orange-700 px-2 py-0.5 rounded-md font-medium"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MY ORDERS & TRACKING (Screen 6) */}
      {activeTab === 'orders' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">
                My Pre-Orders &amp; Live Tracking
              </h2>
              <p className="text-xs text-slate-500">
                Simulated tracking data — updates automatically when Operations batches or dispatches your order.
              </p>
            </div>
          </div>

          {studentOrders.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
              <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-slate-600 font-semibold">No orders yet for {activeStudent?.name}</p>
              <button
                onClick={() => setActiveTab('explore')}
                className="mt-3 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-bold cursor-pointer"
              >
                Pre-Order Dinner
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {studentOrders.map((order) => {
                const currentStepIdx = TRACKING_STEPS.findIndex((s) => s.key === order.tracking_stage);
                return (
                  <div
                    key={order.id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <span className="text-sm font-extrabold text-slate-900">{order.id}</span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                              order.batch_status === 'batched'
                                ? 'bg-emerald-100 text-emerald-800'
                                : order.batch_status === 'cancelled'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {order.batch_status === 'batched'
                              ? `Batched (${order.batch_id})`
                              : order.batch_status === 'cancelled'
                              ? 'Cancelled'
                              : 'Awaiting Batch Cutoff'}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-slate-900 mt-1">{order.restaurant_name}</h3>
                        <p className="text-xs text-slate-500">
                          Window: <strong>{order.slot_label}</strong> • Est. arrival {order.arrival_range} •{' '}
                          {order.delivery_hostel_name}
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="text-lg font-extrabold text-slate-900">₹{order.total_amount.toFixed(2)}</p>
                        <p className="text-xs font-bold text-emerald-600">
                          Delivery fee saved: ₹{order.discount_amount.toFixed(0)}
                        </p>
                        {order.batch_status !== 'cancelled' &&
                          !['picked_up', 'out_for_delivery', 'delivered'].includes(order.tracking_stage) && (
                            <button
                              onClick={() => handleCancelOrder(order.id)}
                              className="mt-2 text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                            >
                              Cancel Pre-Order
                            </button>
                          )}
                      </div>
                    </div>

                    {/* Items summary */}
                    <div className="flex flex-wrap gap-2">
                      {order.items.map((item, idx) => (
                        <span
                          key={idx}
                          className="text-xs bg-slate-50 border border-slate-200 px-3 py-1 rounded-lg text-slate-700"
                        >
                          {item.quantity}× {item.name}
                        </span>
                      ))}
                    </div>

                    {/* 7-Stage Tracker */}
                    {order.batch_status !== 'cancelled' && (
                      <div className="pt-2">
                        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2">
                          <span className="font-semibold text-slate-600 flex items-center gap-1">
                            <Truck className="w-3.5 h-3.5 text-orange-600" /> Order Tracking
                          </span>
                          <span>Simulated tracking data</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
                          {TRACKING_STEPS.map((step, idx) => {
                            const done = idx <= currentStepIdx;
                            return (
                              <div
                                key={step.key}
                                className={`p-2 rounded-xl border text-center transition-colors ${
                                  done
                                    ? 'bg-orange-50 border-orange-300 text-orange-900'
                                    : 'bg-slate-50 border-slate-100 text-slate-400'
                                }`}
                              >
                                <div
                                  className={`w-5 h-5 rounded-full mx-auto mb-1 flex items-center justify-center text-[10px] font-bold ${
                                    done ? 'bg-orange-600 text-white' : 'bg-slate-200 text-slate-500'
                                  }`}
                                >
                                  {idx + 1}
                                </div>
                                <p className="text-[11px] font-semibold leading-tight">{step.label}</p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PROFILE */}
      {activeTab === 'profile' && activeStudent && (
        <div className="max-w-2xl bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl swiggy-gradient text-white flex items-center justify-center text-2xl font-extrabold">
              {activeStudent.name[0]}
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">{activeStudent.name}</h2>
              <p className="text-sm text-slate-500">{activeStudent.hostel_name} • IIT Patna</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-sm">
            <div className="p-3.5 rounded-xl bg-slate-50">
              <p className="text-xs text-slate-500">Total Pre-Orders</p>
              <p className="text-2xl font-extrabold text-slate-900">{studentOrders.length}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-50">
              <p className="text-xs text-emerald-700">Simulated Delivery Savings</p>
              <p className="text-2xl font-extrabold text-emerald-700">₹{totalSavedByStudent.toFixed(0)}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
