# Build from the repo root: docker build -f deploy/Dockerfile .
FROM denoland/deno:2.9.8

WORKDIR /app
COPY server/ .

USER deno
EXPOSE 8000
CMD ["run", "--allow-net=0.0.0.0:8000", "--allow-env=WB_SINGLE_PLAYER", "main.ts"]
