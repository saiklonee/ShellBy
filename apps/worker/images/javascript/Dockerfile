# node:24-slim (24.24.0)
FROM node@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
COPY harness.mjs /harness.mjs
WORKDIR /tmp
USER 65534:65534
ENTRYPOINT ["node", "--max-old-space-size=192", "/harness.mjs"]
