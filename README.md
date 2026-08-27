# spring-boot-jmx-console

Spring Boot starter that adds a built-in JMX web console at `/jmx-console`.

Supports Spring Boot 2.x and 3.x auto-configuration.

## What it provides

- UI tabs mirroring JConsole flow: Overview, Memory, Threads, Classes, VM Summary, MBeans.
- Live charts for memory, CPU, threads, and class loading trends.
- MBeans tree browser with attribute editing and operation invocation panels.
- No connection dialogs: it always connects to the current application JVM.
- JSON API under `/jmx-console/api/**` for runtime metrics and MBean browsing/invocation.
- Java 8+ compatibility.

## Quick start

Add dependency:

```xml
<dependency>
  <groupId>io.github.sp4j</groupId>
  <artifactId>spring-boot-jmx-console</artifactId>
  <version>0.1.0-SNAPSHOT</version>
</dependency>
```

Run your Spring Boot app and open:

- `http://localhost:8080/jmx-console`

If you consume a local `-SNAPSHOT`, install this module first:

```bash
mvn clean install
```

## Local development

Run tests:

```bash
mvn test
```

Run a test app for manual checks:

```bash
mvn -DskipTests spring-boot:run -Dspring-boot.run.main-class=io.github.sp4j.jmxconsole.test.TestApplication
```

Then open `http://localhost:8080/jmx-console`.

## Notes

- This project surfaces JMX runtime and MBean data from `ManagementFactory.getPlatformMBeanServer()`.
- Runtime actions available from UI/API include `Perform GC` and class loading verbose toggle.
- Some MBean attributes and operations may require argument type hints (supported by API payload fields).
- If your host app uses Spring Security, allow `/jmx-console/**` and `/jmx-console/api/**`.

