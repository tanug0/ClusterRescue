# ClusterRescue
### Industrial Spare-Part Intelligence & Downtime Recovery Platform

**Find the Part. Verify the Fit. Recover Production.**

ClusterRescue is a B2B industrial procurement and inventory intelligence platform designed to help manufacturing businesses find urgently needed spare parts across an industrial cluster.

When a machine breaks down, the required spare part may not be available at the affected factory. However, a compatible component may be available at another nearby factory or supplier. ClusterRescue helps discover that stock, evaluate technical compatibility, coordinate supplier quotations, and manage the sourcing process through reservation and delivery tracking.

Built for **Junction 2027 — Problem Statement 2: The Missing Spare Part.**

---

## The Problem

Unexpected machine breakdowns can interrupt manufacturing operations. Finding replacement parts is often difficult because:

- Inventory information is fragmented across factories and suppliers.
- Part descriptions and specifications may be inconsistent.
- A visually similar component may not be technically compatible.
- Stock availability needs confirmation before procurement.
- Procurement, engineering approval, and supplier coordination are disconnected.

## Our Solution

ClusterRescue connects industrial inventory discovery with a structured spare-part recovery workflow.

The platform enables factories to:

1. Discover potentially available spare parts across a simulated industrial network.
2. Import and clean inventory data from CSV and Excel files.
3. Create machine breakdown requests.
4. Identify exact matches and potential alternatives using deterministic compatibility checks.
5. Compare supplier quotations.
6. Require engineering approval for uncertain alternatives.
7. Confirm physical stock and reserve inventory.
8. Track sourcing events and transaction history.

## Key Features

### 1. Industrial Network Dashboard
- Factory-level operational overview.
- Breakdown and sourcing status.
- Inventory visibility and network insights.

### 2. Inventory Intelligence
- Factory inventory management.
- CSV and Excel inventory upload.
- Data cleaning and normalization using Pandas.
- Inventory status and availability tracking.

### 3. Breakdown Management
- Create and manage machine breakdown requests.
- Record required component specifications.
- Track breakdown and recovery status.

### 4. Deterministic Compatibility Engine
Components are classified into three categories:

- **EXACT_MATCH:** Meets the specified compatibility conditions.
- **POTENTIAL_ALTERNATIVE:** May be usable but requires further verification.
- **INCOMPATIBLE:** Does not satisfy the required compatibility conditions.

The matching process is rule-based and explainable rather than relying on an opaque AI-generated decision.

### 5. 3D Industrial Cluster Digital Twin
- Interactive industrial cluster visualization.
- Factory and facility inspection.
- Breakdown highlighting.
- Compatibility-based visual indicators.
- Camera controls and 2D fallback support.

### 6. RFQ & Supplier Quotations
- Create requests for quotations.
- Receive and compare supplier quotations.
- Select a quotation for sourcing.

### 7. Engineering Approval & Stock Reservation
- Engineering approval gate for uncertain alternatives.
- Supplier physical stock confirmation.
- Controlled stock reservation.
- Reservation cancellation and inventory restoration.

### 8. Sourcing Workflow & Audit Trail
The sourcing workflow supports:

`REQUESTED → SUPPLIER_CONFIRMED → ENGINEERING_APPROVED (when required) → RESERVED → DISPATCHED → RECEIVED`

Sourcing events and audit records help track the transaction lifecycle.

### 9. Factory Profiles & Administration
- Factory registration and profiles.
- Role-based access control.
- Administrative management.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| UI | Tailwind CSS, Lucide |
| 3D Visualization | Three.js, React Three Fiber, Drei |
| Maps | Leaflet, OpenStreetMap |
| Backend | Python, FastAPI |
| Database | SQLite |
| Data Processing | Pandas |
| Authentication | JWT, bcrypt |
| Testing | Pytest, Vitest |

## Architecture

```text
React + TypeScript Frontend
          |
          | REST API
          v
     FastAPI Backend
          |
    -----------------
    |       |       |
 Matching  Sourcing Inventory
 Engine    Engine   Management
    |       |       |
    -----------------
          |
        SQLite
```

---

## Getting Started

### Prerequisites

- Node.js and npm
- Python
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/tanug0/ClusterRescue.git
cd ClusterRescue
```

### 2. Start the Backend

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Backend API:

`http://127.0.0.1:8000`

API documentation:

`http://127.0.0.1:8000/docs`

### 3. Start the Frontend

Open another terminal:

```bash
npm --prefix frontend run dev
```

Frontend:

`http://localhost:5173`

**Note:** The commands above use the existing local virtual environment. For a fresh installation, install backend dependencies using the dependency file included in the repository.

---

## Demo Access

The project includes seeded demonstration accounts.

| Account | Username |
|---|---|
| Factory Operator | `operator@apex.sim` |
| Maintenance Engineer | `engineer@apex.sim` |
| Supplier | `supplier@zenith.sim` |
| Supplier | `supplier@bharat.sim` |
| Platform Admin | `admin@clusterrescue.sim` |

**Demo password:** `RescueDemo2027!`

These are demonstration credentials for the seeded environment, not real customer accounts. Their availability depends on the database seed state.

---

## Suggested Demo Journey

1. Log in as the factory operator.
2. Explore the industrial cluster digital twin.
3. Open a breakdown request.
4. Inspect exact matches and potential alternatives.
5. Open the 3D component inspector.
6. Create an RFQ.
7. Log in as a supplier and submit a quotation.
8. Compare quotations and select one.
9. Obtain engineering approval when an alternative requires it.
10. Confirm physical stock and reserve inventory.
11. Track sourcing events and the transaction history.

---

## Testing

### Backend

```powershell
.\backend\.venv\Scripts\pytest.exe -v backend\tests
```

### Frontend

```bash
npm --prefix frontend test
```

### Production Build

```bash
npm --prefix frontend run build
```

---

## Important Scope & Limitations

ClusterRescue is an early-stage hackathon prototype.

- Factory profiles, inventory records, and sourcing transactions use simulated demonstration data.
- No real factory partnerships, supplier integrations, or production deployments are claimed.
- Compatibility classifications are based on deterministic rules and do not replace certified engineering validation.
- Potential alternatives require appropriate human engineering approval.
- 3D component models are illustrative visualizations, not certified CAD models.
- Network distance estimates are not live navigation or verified delivery ETAs.
- Subscription plans and pricing are illustrative; payment processing is not implemented.

## Future Scope

- Pilot validation with real manufacturing MSMEs.
- Real supplier and factory inventory integrations.
- More extensive engineering compatibility standards.
- Live logistics and delivery tracking.
- Production-grade notifications and transaction monitoring.
- Payment and subscription infrastructure.

---

## Team

**Team DevCrew**

Built for Junction 2027.

---

## Project Links

- **GitHub Repository:** https://github.com/tanug0/ClusterRescue

---

*ClusterRescue aims to make industrial spare-part discovery more transparent, technically informed, and coordinated—helping manufacturing businesses recover from unexpected breakdowns.*