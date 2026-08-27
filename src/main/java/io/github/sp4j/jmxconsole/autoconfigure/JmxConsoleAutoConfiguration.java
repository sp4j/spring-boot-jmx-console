package io.github.sp4j.jmxconsole.autoconfigure;

import io.github.sp4j.jmxconsole.service.JmxConsoleService;
import io.github.sp4j.jmxconsole.web.JmxConsoleApiController;
import io.github.sp4j.jmxconsole.web.JmxConsoleController;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.DispatcherServlet;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@ConditionalOnClass(DispatcherServlet.class)
public class JmxConsoleAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public JmxConsoleService jmxConsoleService() {
        return new JmxConsoleService();
    }

    @Bean
    @ConditionalOnMissingBean
    public JmxConsoleController jmxConsoleController() {
        return new JmxConsoleController();
    }

    @Bean
    @ConditionalOnMissingBean
    public JmxConsoleApiController jmxConsoleApiController(JmxConsoleService jmxConsoleService) {
        return new JmxConsoleApiController(jmxConsoleService);
    }

    @Bean
    @ConditionalOnMissingBean(name = "jmxConsoleWebMvcConfigurer")
    public WebMvcConfigurer jmxConsoleWebMvcConfigurer() {
        return new WebMvcConfigurer() {
            @Override
            public void addResourceHandlers(ResourceHandlerRegistry registry) {
                if (!registry.hasMappingForPattern("/jmx-console/**")) {
                    registry.addResourceHandler("/jmx-console/**")
                            .addResourceLocations("classpath:/META-INF/resources/jmx-console/");
                }
            }
        };
    }
}

