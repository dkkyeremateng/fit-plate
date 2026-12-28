# Builds on this computer's own processor, for whichever one the server has.
FROM --platform=$BUILDPLATFORM golang:1.27.5 AS build
ARG TARGETOS TARGETARCH
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
# The compiler's work is kept in one place and used again, so each build is quick and leaves little behind.
RUN --mount=type=cache,target=/root/.cache/go-build CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /fitplate ./cmd/fitplate && mkdir /data

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /fitplate /fitplate
COPY --from=build --chown=nonroot:nonroot /data /data
ENV FITPLATE_DB=/data/fitplate.db FITPLATE_ADDR=:8080
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=1s CMD ["/fitplate", "health"]
ENTRYPOINT ["/fitplate"]
CMD ["serve"]
