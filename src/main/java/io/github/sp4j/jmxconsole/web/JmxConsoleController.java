package io.github.sp4j.jmxconsole.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class JmxConsoleController {

    @GetMapping("/jmx-console")
    public String redirectToIndex() {
        return "forward:/jmx-console/index.html";
    }

    @GetMapping("/jmx-console/")
    public String redirectToIndexWithSlash() {
        return "forward:/jmx-console/index.html";
    }

    @GetMapping({
            "/jmx-console/overview",
            "/jmx-console/memory",
            "/jmx-console/threads",
            "/jmx-console/classes",
            "/jmx-console/vm-summary",
            "/jmx-console/mbeans"
    })
    public String redirectTabToIndex() {
        return "forward:/jmx-console/index.html";
    }
}

