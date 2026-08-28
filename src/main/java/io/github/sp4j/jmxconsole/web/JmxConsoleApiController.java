package io.github.sp4j.jmxconsole.web;

import io.github.sp4j.jmxconsole.service.JmxConsoleService;
import io.github.sp4j.jmxconsole.service.JmxConsoleService.AttributeWriteRequest;
import io.github.sp4j.jmxconsole.service.JmxConsoleService.OperationInvokeRequest;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/jmx-console/api")
public class JmxConsoleApiController {

    private final JmxConsoleService service;

    public JmxConsoleApiController(JmxConsoleService service) {
        this.service = service;
    }

    @GetMapping("/overview")
    public Map<String, Object> overview() {
        return service.overview();
    }

    @GetMapping("/memory")
    public Map<String, Object> memory() {
        return service.memory();
    }

    @PostMapping("/memory/gc")
    public ResponseEntity<Map<String, Object>> runGc() {
        return ResponseEntity.ok(service.runGc());
    }

    @GetMapping("/threads")
    public Map<String, Object> threads() {
        return service.threads();
    }

    @GetMapping("/threads/{threadId}")
    public Map<String, Object> threadDetails(@PathVariable("threadId") long threadId) {
        return service.threadDetails(threadId);
    }

    @GetMapping("/threads/{threadId}/dump")
    public ResponseEntity<byte[]> threadDump(@PathVariable("threadId") long threadId) {
        Map<String, Object> info = service.threadDetails(threadId);
        String name = info.get("name") != null ? String.valueOf(info.get("name")) : "thread-" + threadId;
        String filename = name.replaceAll("[^a-zA-Z0-9._-]", "_") + ".thread-dump.txt.zip";
        byte[] zip = service.threadDumpZip(threadId);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .contentType(MediaType.parseMediaType("application/zip"))
                .body(zip);
    }

    @GetMapping("/classes")
    public Map<String, Object> classesInfo() {
        return service.classesInfo();
    }

    @PostMapping("/classes/verbose/{enabled}")
    public ResponseEntity<Map<String, Object>> setClassVerbose(@PathVariable("enabled") boolean enabled) {
        return ResponseEntity.ok(service.setClassLoadingVerbose(enabled));
    }

    @GetMapping("/vm-summary")
    public Map<String, Object> vmSummary() {
        return service.vmSummary();
    }

    @GetMapping("/mbeans")
    public Map<String, Object> mbeans() {
        return service.mbeans();
    }

    @GetMapping("/mbeans/{objectName}")
    public Map<String, Object> mbeanDetails(@PathVariable("objectName") String objectName) {
        return service.mbeanDetails(objectName);
    }

    @GetMapping("/mbeans/{objectName}/attributes/{attribute}")
    public Map<String, Object> attributeValue(@PathVariable("objectName") String objectName, @PathVariable("attribute") String attribute) {
        return service.readAttribute(objectName, attribute);
    }

    @PostMapping("/mbeans/{objectName}/attributes/{attribute}")
    public ResponseEntity<Map<String, Object>> writeAttribute(
            @PathVariable("objectName") String objectName,
            @PathVariable("attribute") String attribute,
            @RequestBody AttributeWriteRequest request) {
        return ResponseEntity.ok(service.writeAttribute(objectName, attribute, request));
    }

    @PostMapping("/mbeans/{objectName}/operations/{operation}")
    public ResponseEntity<Map<String, Object>> invokeOperation(
            @PathVariable("objectName") String objectName,
            @PathVariable("operation") String operation,
            @RequestBody OperationInvokeRequest request) {
        return ResponseEntity.ok(service.invokeOperation(objectName, operation, request));
    }

    @PostMapping("/mbeans/{objectName}/evaluate")
    public ResponseEntity<Map<String, Object>> evaluateExpression(
            @PathVariable("objectName") String objectName,
            @RequestBody EvaluateExpressionRequest request) {
        String expression = request == null ? null : request.getExpression();
        return ResponseEntity.ok(service.evaluateMBeanExpression(objectName, expression));
    }

    public static final class EvaluateExpressionRequest {
        private String expression;

        public String getExpression() {
            return expression;
        }

        public void setExpression(String expression) {
            this.expression = expression;
        }
    }
}

