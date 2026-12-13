"""ML package. Adds ../backend to sys.path so `app.*` (database models) can be imported
when running e.g.  python -m ml.train  from the project root."""
import sys
from pathlib import Path

_BACKEND = Path(__file__).resolve().parents[1] / "backend"
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))
