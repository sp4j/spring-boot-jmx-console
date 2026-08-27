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
}

