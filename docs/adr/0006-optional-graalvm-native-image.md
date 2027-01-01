# ADR-0006: GraalVM native image is an optional packaging target

- **Status:** accepted
- **Date:** 2026-12-30
- **Decision:** The CLI runs as a JVM application by default and can optionally be built into a GraalVM native executable; the resources the binary needs are declared through a resource-inclusion pattern and native-image configuration files.
- **Reasoning:** [Build, configuration and operations](../architecture/parts/operations.md)
- **Consequences:** Tests and the normal run loop use the JVM; any new classpath resource must be covered by the native-image resource pattern, and native-image builds are explicit, not part of routine verification.
