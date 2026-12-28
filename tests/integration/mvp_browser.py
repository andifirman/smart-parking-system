"""Opt-in browser acceptance against the built UI, local models and real Postgres."""

import os
import socket
import subprocess
import sys
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from apps.api.app.models.plate_attempt import CaptureEvidence
from apps.api.app.models.visit import ParkingSettlement, ParkingVisit, VisitEvent
from conftest import PASSWORD
from test_memberships import configure, enroll
from test_pricing import create_rate, select_default
from test_vehicles import make_operator


def run_phase(phase):
    # Reserve a loopback socket for the child. Never point the browser at an
    # existing development server or let it operate on the application DB.
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        origin = f"http://127.0.0.1:{listener.getsockname()[1]}"
        env = dict(
            os.environ,
            APP_ORIGIN=origin,
            ARDUINO_PORT="",
            PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK="True",
        )
        if phase == "outage":
            env["ANPR_DETECTOR_PATH"] = str(Path(env["EVIDENCE_DIR"]) / "absent.pt")
        command = [
            sys.executable,
            "-m",
            "uvicorn",
            "apps.api.app.main:app",
            "--fd",
            str(listener.fileno()),
            "--no-access-log",
        ]
        if sys.platform == "darwin":
            command[:0] = [
                "sandbox-exec",
                "-p",
                '(version 1)(allow default)(deny network-outbound (remote ip "*:*"))(allow network-outbound (remote ip "localhost:*"))',
            ]
        with subprocess.Popen(
            command, env=env, pass_fds=(listener.fileno(),)
        ) as server:
            try:
                subprocess.run(
                    ["node", Path(__file__).with_name("mvp.mjs"), origin, phase],
                    env=dict(os.environ, MVP_TEST_PASSWORD=PASSWORD),
                    check=True,
                    timeout=150,
                )
            finally:
                server.terminate()


def test_software_mvp(admin_client, database):
    make_operator(database)
    rate = create_rate(admin_client, amount_rupiah=10001)
    select_default(admin_client, rate).raise_for_status()
    configure(admin_client)
    enroll(admin_client, plate="D161AA")
    engine = database[0]
    run_phase("regular")
    with Session(engine) as db:
        paid = db.scalars(select(ParkingSettlement)).one()
        reference = paid.request_id
        assert paid.amount_rupiah == 10001
        assert db.get(ParkingVisit, paid.visit_id).state == "AWAITING_DEPARTURE"
        assert db.scalars(
            select(VisitEvent).where(VisitEvent.command == "exit_timeout")
        ).one()
    run_phase("restart")
    configure(admin_client, version=1, benefit_type="percentage", benefit_value=10)
    run_phase("discount")
    run_phase("outage")
    with Session(engine) as db:
        visits = db.execute(
            select(ParkingVisit, ParkingSettlement)
            .join(ParkingSettlement)
            .order_by(ParkingVisit.entered_at)
        ).all()
        assert [(v.plate, s.method, s.amount_rupiah) for v, s in visits] == [
            ("D171AA", "CASH", 10001),
            ("D161AA", "NO_PAYMENT_REQUIRED", 0),
            ("D161AA", "CASH", 9001),
        ]
        assert visits[0][1].request_id == reference
        assert visits[1][0].vehicle_id == visits[2][0].vehicle_id
        for visit, _ in visits:
            assert visit.state == "COMPLETED" and visit.actual_microseconds > 0
        assert (
            db.scalars(
                select(ParkingVisit.state).where(ParkingVisit.plate == "D189AA")
            ).one()
            == "CANCELLED"
        )
        photos = db.scalars(select(CaptureEvidence)).all()
        assert len(photos) == 7 and all(row.checksum for row in photos)
