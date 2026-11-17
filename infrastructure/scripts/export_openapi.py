"""Print the API contract without loading models or opening hardware."""

import json

from apps.api.app.main import app


if __name__ == "__main__":
    print(json.dumps(app.openapi(), sort_keys=True))
