FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /workspace
COPY pom.xml .
COPY apps/orders/pom.xml apps/orders/
COPY apps/orders/src apps/orders/src
COPY db/schema.sql apps/orders/src/main/resources/schema.sql
RUN mvn -f apps/orders/pom.xml -B -ntp clean package -DskipTests

FROM eclipse-temurin:17-jre
RUN groupadd -g 10001 appuser && useradd -u 10001 -g appuser -M -s /usr/sbin/nologin appuser
WORKDIR /app
COPY --from=build /workspace/apps/orders/target/app.jar app.jar
USER 10001:10001
EXPOSE 8080
HEALTHCHECK CMD curl -fsS http://localhost:8080/actuator/health/readiness || exit 1
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=65", "-jar", "app.jar"]
