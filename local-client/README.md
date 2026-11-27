# SRH Berlin MakerLab — Bambu Studio Station Gateway (Secondary Client)

A secondary local desktop GUI client designed for MakerLab workstations. It mirrors the official **SRH University Berlin 3D Printing System** interface, authenticates students via their matriculation number, scopes access exclusively to their authorized CAD model, and directly launches **Bambu Studio** (`bambu-studio.exe`) with the model loaded into the build plate.

---

## Quick Start (1-Click Launch)

Simply double-click:
```bat
local-client\run_client.bat
```
This automatically:
1. Starts the lightweight local server on `http://127.0.0.1:5175`.
2. Opens a dedicated native application window (Edge/Chrome App Mode, with zero browser address bars).
3. Connects to the local Bambu Studio installation at `C:\Program Files\Bambu Studio\bambu-studio.exe`.

*Alternative manual start:*
```bash
cd local-client
python server.py
# Open http://127.0.0.1:5175 in any browser
```

---

## Stakeholder Demo Workflow

1. **Step 1: Mockup Login Screen**
   - The station displays the official SRH University stage with the FDM gantry backdrop and curved orange flow ribbon.
   - Click the **"1-Click Stakeholder Demo Account"** button (`Anna Müller - 1100421`), or manually type matriculation `1100421` and password `password123`.
   - Click **"Login & Verify Access"**.

2. **Step 2: Authenticated Access & Model Verification**
   - The workstation unlocks and presents:
     - Student profile: `Anna Müller` (`1100421`) • *B.Eng. Applied Mechatronics*.
     - Print Request: `PR-001` • *Approved by Ajinkya Keskar*.
     - Assigned Workstation: `Bambu Lab X1-Carbon (AMS Station 01)`.
     - Authorized Model: **`EV hood final.stl`** (2.65 MB, SHA-256 cryptographically verified).

3. **Step 3: Launch Bambu Studio**
   - Click **"🚀 Launch Bambu Studio"**.
   - The local client executes `bambu-studio.exe` passing `"EV hood final.stl"` as the CLI argument.
   - Bambu Studio opens immediately with the EV hood model placed on the virtual build plate!
   - The GUI displays live confirmation with the running process PID.

4. **Step 4: Zero-Residue Purge on Logout**
   - Click **"End Session & Secure Purge"**.
   - The session token is revoked, volatile workstation cache is shredded, and the station resets to the locked login screen for the next student.

---

## Security Architecture & Threat Mitigation
For the complete technical brainstorm on preventing network interception, Insecure Direct Object Reference (IDOR/BOLA) exploits, and multi-tenant lab workstation data leakage, refer to the full architectural document in the project artifacts:
`bambu_studio_secondary_client_and_security_plan.md`
