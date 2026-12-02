# Clean-machine test of the GIRA backend that ships inside the VSIX.
# The image has only what the README asks users to install: Python 3.12 (the minimum) and Git.
# No GIRA repo, no .venv, no packages: the smoke test creates the private venv and installs the pinned set itself.
FROM python:3.12-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends git unzip ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/gira
COPY gira.vsix smoke_backend.py ./
RUN unzip -q gira.vsix 'extension/backend-bundle/*' -d vsix

CMD ["python", "/opt/gira/smoke_backend.py"]
