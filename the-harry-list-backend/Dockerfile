# Stage 1: Build backend
FROM maven:3.9-eclipse-temurin-26@sha256:b2c1ad85954592f9928e84327c65201f308ad9b5d8ed7d5b823717c97bf23fbb AS build
WORKDIR /app
COPY pom.xml .
# Resolve dependencies in their own layer, so a source-only change does not download them again.
RUN mvn -q -B dependency:go-offline
COPY src ./src
# Release version (the release PR title, passed by CI); feeds the Sentry release name. Declared
# after go-offline so a new version does not invalidate the dependency layer.
ARG APP_VERSION=0.0.0
RUN mvn -B clean package -DskipTests -Dapp.version="$APP_VERSION"

# Stage 2: Run backend
# Alpine/musl JRE: a much smaller image with far fewer OS packages to trip vulnerability scanners
# than the Ubuntu-based tag. Safe for this app: it is pure Java (no native libraries), the PDF
# export uses OpenPDF's built-in fonts (no system fonts needed), and the JDK bundles its own
# timezone data, so TZ=Europe/Amsterdam works without the OS tzdata package.
FROM eclipse-temurin:25-jre-alpine@sha256:69c2a26e9894016e274c880fa542956d005b3755f84db765145185e87405bd89
WORKDIR /app

# Pull the latest Alpine security fixes: the temurin base image is rebuilt less often than Alpine
# patches OpenSSL, expat and friends, so without this the image ships known, already-fixed CVEs.
# Then curl for the health check, and a non-root user (busybox addgroup/adduser syntax).
RUN apk upgrade --no-cache \
    && apk add --no-cache curl \
    && addgroup -S appgroup && adduser -S -G appgroup appuser

COPY --from=build /app/target/the-harry-list-backend-*.jar app.jar

# Switch to non-root user
USER appuser

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=30s --retries=3 \
  CMD curl -f http://localhost:8080/actuator/health || exit 1
ENTRYPOINT ["java", "-jar", "app.jar"]
