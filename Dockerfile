FROM golang:1.27.5 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /fitplate ./cmd/fitplate && mkdir /data

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /fitplate /fitplate
COPY --from=build --chown=nonroot:nonroot /data /data
ENV FITPLATE_DB=/data/fitplate.db FITPLATE_ADDR=:8080
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD ["/fitplate", "health"]
ENTRYPOINT ["/fitplate"]
CMD ["serve"]
