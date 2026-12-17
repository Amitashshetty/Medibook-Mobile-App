import os
import sqlite3
from datetime import datetime
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
WWW_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "www"))
DB_PATH = os.path.join(BASE_DIR, "medibook.db")

app = Flask(__name__, static_folder=WWW_DIR, static_url_path="")
CORS(app)

ALL_SLOTS = [
    "09:30 AM", "10:00 AM", "10:30 AM", "11:00 AM",
    "11:30 AM", "04:00 PM", "04:30 PM", "05:00 PM", "05:30 PM"
]


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        CREATE TABLE IF NOT EXISTS doctors (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            specialty TEXT NOT NULL,
            clinic TEXT NOT NULL,
            experience TEXT NOT NULL,
            fee INTEGER NOT NULL,
            rating REAL NOT NULL,
            bio TEXT NOT NULL,
            initials TEXT NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            phone TEXT,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'patient',
            doctor_id INTEGER
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS appointments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            patient_id INTEGER NOT NULL,
            patient_name TEXT NOT NULL,
            doctor_id INTEGER NOT NULL,
            doctor_name TEXT NOT NULL,
            specialty TEXT NOT NULL,
            clinic TEXT NOT NULL,
            fee INTEGER NOT NULL,
            date TEXT NOT NULL,
            time_slot TEXT NOT NULL,
            visit_type TEXT NOT NULL,
            notes TEXT,
            status TEXT NOT NULL DEFAULT 'Confirmed',
            created_at TEXT NOT NULL
        )
    """)

    if cur.execute("SELECT COUNT(*) FROM doctors").fetchone()[0] == 0:
        sample_doctors = [
            ("Dr. Ananya Sharma", "General Physician", "City Care Clinic", "9 yrs exp", 325, 4.9,
             "MD Internal Medicine. Focused on preventive health, fever management, and chronic care.", "AS"),
            ("Dr. Rajesh Verma", "Cardiologist", "HeartLine Medical Center", "14 yrs exp", 325, 4.8,
             "Senior cardiologist specializing in hypertension, ECG evaluation, and preventive heart care.", "RV"),
            ("Dr. Meera Nair", "Dermatologist", "Glow & Skin Clinic", "8 yrs exp", 325, 4.9,
             "Specialist in clinical dermatology, allergy treatment, and skin & hair consultations.", "MN"),
            ("Dr. Arjun Patel", "Pediatrician", "Little Steps Hospital", "11 yrs exp", 325, 4.8,
             "Child health specialist for vaccinations, nutrition guidance, and pediatric consultations.", "AP"),
            ("Dr. Kavita Joshi", "Orthopedic", "Active Joint Clinic", "10 yrs exp", 325, 4.7,
             "Treats joint pain, sports injuries, back pain, and post-fracture rehabilitation.", "KJ"),
            ("Dr. Vikram Singh", "ENT Specialist", "ClearCare ENT Clinic", "12 yrs exp", 325, 4.8,
             "Expert in sinus care, ear infections, throat allergies, and voice disorders.", "VS"),
        ]
        cur.executemany("""
            INSERT INTO doctors (name, specialty, clinic, experience, fee, rating, bio, initials)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, sample_doctors)

    if cur.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0:
        cur.execute("""
            INSERT INTO users (name, email, phone, password_hash, role, doctor_id)
            VALUES (?, ?, ?, ?, ?, ?)
        """, ("Demo Patient", "patient@medibook.com", "9876543210",
              generate_password_hash("123456"), "patient", None))

        cur.execute("""
            INSERT INTO users (name, email, phone, password_hash, role, doctor_id)
            VALUES (?, ?, ?, ?, ?, ?)
        """, ("Dr. Ananya Sharma", "doctor@medibook.com", "9124450268",
              generate_password_hash("123456"), "doctor", 1))

    conn.commit()
    conn.close()


@app.route("/")
def serve_index():
    return send_from_directory(WWW_DIR, "index.html")


@app.route("/api/doctors", methods=["GET"])
def get_doctors():
    q = (request.args.get("q") or "").strip().lower()
    specialty = (request.args.get("specialty") or "").strip()

    conn = get_db()
    rows = conn.execute("SELECT * FROM doctors ORDER BY id ASC").fetchall()
    conn.close()

    doctors = [dict(r) for r in rows]
    if specialty and specialty.lower() != "all":
        doctors = [d for d in doctors if d["specialty"].lower() == specialty.lower()]
    if q:
        doctors = [
            d for d in doctors
            if q in d["name"].lower() or q in d["specialty"].lower() or q in d["clinic"].lower()
        ]
    return jsonify({"doctors": doctors})


@app.route("/api/doctors/<int:doctor_id>/slots", methods=["GET"])
def get_slots(doctor_id):
    date_str = request.args.get("date") or datetime.now().strftime("%Y-%m-%d")
    conn = get_db()
    booked_rows = conn.execute("""
        SELECT time_slot FROM appointments
        WHERE doctor_id = ? AND date = ? AND status != 'Cancelled'
    """, (doctor_id, date_str)).fetchall()
    conn.close()

    booked = {r["time_slot"] for r in booked_rows}
    slots = [{"time": s, "available": s not in booked} for s in ALL_SLOTS]
    return jsonify({"date": date_str, "slots": slots})


@app.route("/api/auth/signup", methods=["POST"])
def signup():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    phone = (data.get("phone") or "").strip()
    password = data.get("password") or ""

    if not name or not email or len(password) < 4:
        return jsonify({"error": "Please enter name, valid email, and password (min 4 chars)."}), 400

    conn = get_db()
    try:
        cur = conn.cursor()
        cur.execute("""
            INSERT INTO users (name, email, phone, password_hash, role, doctor_id)
            VALUES (?, ?, ?, ?, 'patient', NULL)
        """, (name, email, phone, generate_password_hash(password)))
        conn.commit()
        user_id = cur.lastrowid
    except sqlite3.IntegrityError:
        conn.close()
        return jsonify({"error": "Email already registered. Please log in."}), 409

    conn.close()
    return jsonify({
        "user": {"id": user_id, "name": name, "email": email, "phone": phone, "role": "patient", "doctor_id": None}
    }), 201


@app.route("/api/auth/login", methods=["POST"])
def login():
    data = request.get_json() or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    role = (data.get("role") or "patient").strip().lower()

    conn = get_db()
    user = conn.execute("SELECT * FROM users WHERE email = ? AND role = ?", (email, role)).fetchone()
    conn.close()

    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": f"Invalid {role} email or password."}), 401

    return jsonify({
        "user": {
            "id": user["id"],
            "name": user["name"],
            "email": user["email"],
            "phone": user["phone"],
            "role": user["role"],
            "doctor_id": user["doctor_id"]
        }
    })


@app.route("/api/appointments", methods=["GET"])
def list_appointments():
    user_id = request.args.get("user_id", type=int)
    role = (request.args.get("role") or "patient").lower()
    doctor_id = request.args.get("doctor_id", type=int)

    conn = get_db()
    if role == "doctor" and doctor_id:
        rows = conn.execute("""
            SELECT * FROM appointments WHERE doctor_id = ? ORDER BY date DESC, id DESC
        """, (doctor_id,)).fetchall()
    elif user_id:
        rows = conn.execute("""
            SELECT * FROM appointments WHERE patient_id = ? ORDER BY date DESC, id DESC
        """, (user_id,)).fetchall()
    else:
        rows = []
    conn.close()

    return jsonify({"appointments": [dict(r) for r in rows]})


@app.route("/api/appointments", methods=["POST"])
def create_appointment():
    data = request.get_json() or {}
    patient_id = data.get("patient_id")
    patient_name = (data.get("patient_name") or "").strip()
    doctor_id = data.get("doctor_id")
    date_str = (data.get("date") or "").strip()
    time_slot = (data.get("time_slot") or "").strip()
    visit_type = (data.get("visit_type") or "In-person").strip()
    notes = (data.get("notes") or "").strip()

    if not all([patient_id, patient_name, doctor_id, date_str, time_slot]):
        return jsonify({"error": "Missing required booking fields."}), 400

    conn = get_db()
    doctor = conn.execute("SELECT * FROM doctors WHERE id = ?", (doctor_id,)).fetchone()
    if not doctor:
        conn.close()
        return jsonify({"error": "Doctor not found."}), 404

    conflict = conn.execute("""
        SELECT id FROM appointments
        WHERE doctor_id = ? AND date = ? AND time_slot = ? AND status != 'Cancelled'
    """, (doctor_id, date_str, time_slot)).fetchone()

    if conflict:
        conn.close()
        return jsonify({"error": "This time slot is already booked. Choose another slot."}), 409

    cur = conn.cursor()
    cur.execute("""
        INSERT INTO appointments
        (patient_id, patient_name, doctor_id, doctor_name, specialty, clinic, fee, date, time_slot, visit_type, notes, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Confirmed', ?)
    """, (
        patient_id, patient_name, doctor["id"], doctor["name"], doctor["specialty"],
        doctor["clinic"], doctor["fee"], date_str, time_slot, visit_type, notes,
        datetime.now().isoformat()
    ))
    conn.commit()
    new_id = cur.lastrowid
    appt = dict(conn.execute("SELECT * FROM appointments WHERE id = ?", (new_id,)).fetchone())
    conn.close()

    return jsonify({"appointment": appt}), 201


@app.route("/api/appointments/<int:appt_id>", methods=["PATCH"])
def update_appointment(appt_id):
    data = request.get_json() or {}
    status = data.get("status")
    if status not in ("Confirmed", "Completed", "Cancelled"):
        return jsonify({"error": "Invalid status."}), 400

    conn = get_db()
    conn.execute("UPDATE appointments SET status = ? WHERE id = ?", (status, appt_id))
    conn.commit()
    conn.close()
    return jsonify({"id": appt_id, "status": status})


if __name__ == "__main__":
    init_db()
    app.run(host="0.0.0.0", port=5000, debug=True)