# Swiggy Campus Batches

**Tagline:** *"Pre-order together. Save together. Eat on time."*

> **Competition Prototype Disclaimer:** Built for the **Swiggy Food for Thought 2.0** challenge. All pricing, campus coordinates, delivery windows, rider availability, and order tracking states are simulated for demonstration purposes. This is not an official Swiggy production service.

---

## Architecture

- **Backend (`backend/`)**: Python FastAPI + SQLite + SQLAlchemy (`campus_batches.db`)
  - Deterministic batching engine (`services/batching_engine.py`)
  - Nearest-neighbor campus route optimizer (`services/route_optimizer.py`)
  - Capacity-aware rider assignment (`services/rider_assignment.py`)
  - Configurable Campus Batch pricing engine (`services/pricing_engine.py`)
  - Server-side Swiggy Food MCP client (`services/swiggy_mcp.py`) with automatic fallback to seeded campus data
- **Frontend (`frontend/`)**: React + TypeScript + Vite + Tailwind CSS + Lucide Icons + Leaflet (OpenStreetMap) + Recharts

---

## Startup Commands

### 1. Backend (FastAPI on port 8000)
```powershell
cd backend
.\.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (Vite on port 5173)
```powershell
cd frontend
npm run dev
```

Open **http://localhost:5173** in your browser.

---

## Competition Demo Walkthrough

1. **Reset / Initial State**: The app seeds 5 confirmed, unbatched pre-orders for the **7:30 PM–8:00 PM** window (`ORD-1001` to `ORD-1005`). Use **Reset Demo Data** in the top bar anytime to restore this state.
2. **Student App**:
   - Switch between **Student A–E** using the active student selector.
   - Browse **7:00–7:30 PM**, **7:30–8:00 PM**, **8:00–8:30 PM**, and **8:30–9:00 PM** arrival windows (each showing its earlier ordering cutoff).
   - Open a restaurant, add items to cart, review the **₹35 regular vs ₹10 Campus Batch** savings breakdown, accept the scheduled window consent, and place a pre-order.
3. **Operations Dashboard**:
   - Switch to **Operations Dashboard** in the top navbar.
   - Verify all student pre-orders appear in **Incoming Orders**.
   - Click **Generate Batches** — Restaurant A orders form **Batch B001** (3 orders) and Restaurant B orders form **Batch B002** (2 orders).
   - Click **Auto-Assign** (or pick a rider) on each batch; capacity limits are enforced.
   - Click each batch card to inspect its **Pickup → Hostel 1 → Hostel 2** route on the **Leaflet Campus Map**.
   - Update batch status to **Dispatched**, then switch back to **Student App → My Orders** to see the 7-stage tracker advance to **Out for Delivery**.
