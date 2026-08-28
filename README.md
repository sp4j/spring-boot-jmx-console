# spring-boot-jmx-console

`spring-boot-jmx-console` is a **zero-config Spring Boot component** that adds a built-in web console at `/jmx-console` and connects directly to the **current JVM**.

It provides a JConsole-like monitoring experience inside your application UI, without opening remote JMX ports, running desktop tools, or setting up extra agents.

## Why use it

- Replaces the day-to-day observability flow of JConsole with a browser UI in your app.
- Zero config: add dependency and open `/jmx-console`.
- Works great in cloud/Kubernetes environments where desktop JMX access is hard or blocked.
- Useful for quick production diagnostics through secured app endpoints.
- Supports Spring Boot 2.x and 3.x auto-configuration.

## Features

- Tabs similar to JConsole: `Overview`, `Memory`, `Threads`, `Classes`, `VM Summary`, `MBeans`.
- Runtime charts for memory, CPU, thread count, and class loading.
- Thread inspector with per-thread details and downloadable thread dump (`.zip`).
- MBeans browser with attribute/operation metadata and expression evaluation.
- Built-in JSON API under `/jmx-console/api/**`.
- Java 8+ compatibility.

## Screenshots

![JMX Console Overview](docs/images/jmx-console-overview.png)

![JMX Console MBeans](docs/images/jmx-console-mbeans.png)

## Quick start

Add dependency:

```xml
<dependency>
  <groupId>io.github.sp4j</groupId>
  <artifactId>spring-boot-jmx-console</artifactId>
  <version>0.1.0-SNAPSHOT</version>
</dependency>
```

Run your app and open:

- `http://localhost:8080/jmx-console`

If using local `-SNAPSHOT`:

```bash
mvn clean install
```

## Local development

Run tests:

```bash
mvn test
```

Run test app:

```bash
mvn -DskipTests spring-boot:run -Dspring-boot.run.main-class=io.github.sp4j.jmxconsole.test.TestApplication
```

Then open `http://localhost:8080/jmx-console`.

## Security note

If your application uses Spring Security, allow access to:

- `/jmx-console/**`
- `/jmx-console/api/**`

