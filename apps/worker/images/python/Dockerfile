# python:3.14-slim (3.14.11)
FROM python@sha256:6d1ef73b35eb9aa9e2e268517bc82e2e8ec7a74dbac397b46c70b020331084d0
COPY harness.py /harness.py
WORKDIR /tmp
USER 65534:65534
ENTRYPOINT ["python", "-u", "/harness.py"]
