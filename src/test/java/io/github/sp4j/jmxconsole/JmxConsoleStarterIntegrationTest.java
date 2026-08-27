package io.github.sp4j.jmxconsole;

import io.github.sp4j.jmxconsole.test.TestApplication;
import java.net.URLEncoder;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(classes = TestApplication.class)
@AutoConfigureMockMvc
class JmxConsoleStarterIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void shouldServeUiPage() throws Exception {
        mockMvc.perform(get("/jmx-console"))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl("/jmx-console/index.html"));

        mockMvc.perform(get("/jmx-console/index.html"))
                .andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString("JMX Console")));

        mockMvc.perform(get("/jmx-console/overview"))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl("/jmx-console/index.html"));

        mockMvc.perform(get("/jmx-console/mbeans").param("bean", "java.lang:type=OperatingSystem"))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl("/jmx-console/index.html"));

        mockMvc.perform(get("/jmx-console/styles.css"))
                .andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString(".app")));
    }

    @Test
    void shouldExposeOverviewApi() throws Exception {
        mockMvc.perform(get("/jmx-console/api/overview"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.vmName").exists())
                .andExpect(jsonPath("$.heap.used").exists())
                .andExpect(jsonPath("$.threadCount").exists());
    }

    @Test
    void shouldExposeMBeansApi() throws Exception {
        mockMvc.perform(get("/jmx-console/api/mbeans"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").isNumber())
                .andExpect(jsonPath("$.domains").isMap());
    }

    @Test
    void shouldSupportRuntimeActions() throws Exception {
        mockMvc.perform(post("/jmx-console/api/memory/gc"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.heap.used").exists());

        mockMvc.perform(post("/jmx-console/api/classes/verbose/false"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verbose").exists());

        mockMvc.perform(get("/jmx-console/api/threads"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.threads").isArray());
    }

    @Test
    void shouldExposeVmSummaryProperties() throws Exception {
        mockMvc.perform(get("/jmx-console/api/vm-summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.environmentVariables").isMap())
                .andExpect(jsonPath("$.springProperties").isMap());
    }

    @Test
    void shouldEvaluateMBeanExpression() throws Exception {
        String objectName = URLEncoder.encode("java.lang:type=Runtime", "UTF-8");
        mockMvc.perform(post("/jmx-console/api/mbeans/" + objectName + "/evaluate")
                        .contentType("application/json")
                        .content("{\"expression\":\"bean.Name\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.value").isString())
                .andExpect(jsonPath("$.value").isNotEmpty());
    }
}

