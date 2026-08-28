package io.github.sp4j.jmxconsole.service;

import groovy.lang.Binding;
import groovy.lang.GroovyShell;
import groovy.lang.GroovyObjectSupport;
import groovy.lang.MissingPropertyException;
import java.lang.management.ClassLoadingMXBean;
import java.lang.management.CompilationMXBean;
import java.lang.management.GarbageCollectorMXBean;
import java.lang.management.ManagementFactory;
import java.lang.management.MemoryMXBean;
import java.lang.management.MemoryPoolMXBean;
import java.lang.management.MemoryUsage;
import java.lang.management.OperatingSystemMXBean;
import java.lang.management.RuntimeMXBean;
import java.lang.management.ThreadInfo;
import java.lang.management.ThreadMXBean;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import javax.management.Attribute;
import javax.management.AttributeList;
import javax.management.DynamicMBean;
import javax.management.MBeanAttributeInfo;
import javax.management.MBeanInfo;
import javax.management.MBeanOperationInfo;
import javax.management.MBeanParameterInfo;
import javax.management.MBeanServer;
import javax.management.ObjectName;

public class JmxConsoleService {

    private final MBeanServer mBeanServer = ManagementFactory.getPlatformMBeanServer();
    private final RuntimeMXBean runtimeMXBean = ManagementFactory.getRuntimeMXBean();
    private final MemoryMXBean memoryMXBean = ManagementFactory.getMemoryMXBean();
    private final ThreadMXBean threadMXBean = ManagementFactory.getThreadMXBean();
    private final ClassLoadingMXBean classLoadingMXBean = ManagementFactory.getClassLoadingMXBean();
    private final OperatingSystemMXBean operatingSystemMXBean = ManagementFactory.getOperatingSystemMXBean();
    private final CompilationMXBean compilationMXBean = ManagementFactory.getCompilationMXBean();
    private final Map<String, String> springProperties;

    public JmxConsoleService() {
        this(Collections.<String, String>emptyMap());
    }

    public JmxConsoleService(Map<String, String> springProperties) {
        this.springProperties = new TreeMap<String, String>(springProperties == null ? Collections.<String, String>emptyMap() : springProperties);
    }

    public Map<String, Object> overview() {
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("vmName", runtimeMXBean.getVmName());
        result.put("vmVendor", runtimeMXBean.getVmVendor());
        result.put("vmVersion", runtimeMXBean.getVmVersion());
        result.put("specName", runtimeMXBean.getSpecName());
        result.put("uptimeMs", runtimeMXBean.getUptime());
        result.put("startTime", new Date(runtimeMXBean.getStartTime()));
        result.put("pid", resolvePid(runtimeMXBean.getName()));
        result.put("availableProcessors", operatingSystemMXBean.getAvailableProcessors());
        result.put("osName", operatingSystemMXBean.getName());
        result.put("osVersion", operatingSystemMXBean.getVersion());
        result.put("osArch", operatingSystemMXBean.getArch());

        MemoryUsage heap = memoryMXBean.getHeapMemoryUsage();
        MemoryUsage nonHeap = memoryMXBean.getNonHeapMemoryUsage();
        result.put("heap", memoryUsageMap(heap));
        result.put("nonHeap", memoryUsageMap(nonHeap));

        result.put("threadCount", threadMXBean.getThreadCount());
        result.put("daemonThreadCount", threadMXBean.getDaemonThreadCount());
        result.put("peakThreadCount", threadMXBean.getPeakThreadCount());

        result.put("loadedClassCount", classLoadingMXBean.getLoadedClassCount());
        result.put("totalLoadedClassCount", classLoadingMXBean.getTotalLoadedClassCount());
        result.put("unloadedClassCount", classLoadingMXBean.getUnloadedClassCount());

        result.put("systemLoadAverage", operatingSystemMXBean.getSystemLoadAverage());
        result.put("processCpuLoad", optionalProcessCpuLoad());
        return result;
    }

    public Map<String, Object> memory() {
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("heap", memoryUsageMap(memoryMXBean.getHeapMemoryUsage()));
        result.put("nonHeap", memoryUsageMap(memoryMXBean.getNonHeapMemoryUsage()));

        List<Map<String, Object>> pools = new ArrayList<Map<String, Object>>();
        for (MemoryPoolMXBean bean : ManagementFactory.getMemoryPoolMXBeans()) {
            Map<String, Object> pool = new LinkedHashMap<String, Object>();
            pool.put("name", bean.getName());
            pool.put("type", String.valueOf(bean.getType()));
            pool.put("valid", bean.isValid());
            pool.put("usage", memoryUsageMap(bean.getUsage()));
            pool.put("peakUsage", memoryUsageMap(bean.getPeakUsage()));
            pool.put("collectionUsage", memoryUsageMap(bean.getCollectionUsage()));
            pools.add(pool);
        }
        result.put("memoryPools", pools);
        return result;
    }

    public Map<String, Object> threads() {
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("threadCount", threadMXBean.getThreadCount());
        result.put("peakThreadCount", threadMXBean.getPeakThreadCount());
        result.put("daemonThreadCount", threadMXBean.getDaemonThreadCount());
        result.put("totalStartedThreadCount", threadMXBean.getTotalStartedThreadCount());

        long[] deadlocked = threadMXBean.findDeadlockedThreads();
        result.put("deadlockedThreads", deadlocked == null ? Collections.emptyList() : toLongList(deadlocked));

        boolean cpuTimeSupported = threadMXBean.isThreadCpuTimeSupported();
        if (cpuTimeSupported && !threadMXBean.isThreadCpuTimeEnabled()) {
            threadMXBean.setThreadCpuTimeEnabled(true);
        }

        long[] allIds = threadMXBean.getAllThreadIds();
        List<Map<String, Object>> rows = new ArrayList<Map<String, Object>>();
        for (long id : allIds) {
            ThreadInfo info = threadMXBean.getThreadInfo(id, 20);
            if (info == null) {
                continue;
            }
            Map<String, Object> row = new LinkedHashMap<String, Object>();
            row.put("id", info.getThreadId());
            row.put("name", info.getThreadName());
            row.put("state", String.valueOf(info.getThreadState()));
            row.put("blockedCount", info.getBlockedCount());
            row.put("waitedCount", info.getWaitedCount());
            row.put("lockName", info.getLockName());
            row.put("lockOwnerName", info.getLockOwnerName());
            row.put("daemon", info.isDaemon());
            row.put("stackTrace", stackTraceLines(info));
            if (cpuTimeSupported) {
                row.put("cpuTimeNs", threadMXBean.getThreadCpuTime(id));
                row.put("userTimeNs", threadMXBean.getThreadUserTime(id));
            }
            rows.add(row);
        }

        rows.sort(new Comparator<Map<String, Object>>() {
            @Override
            public int compare(Map<String, Object> a, Map<String, Object> b) {
                long aTime = asLong(a.get("cpuTimeNs"));
                long bTime = asLong(b.get("cpuTimeNs"));
                return Long.compare(bTime, aTime);
            }
        });

        result.put("threads", rows);
        return result;
    }

    public Map<String, Object> threadDetails(long threadId) {
        ThreadInfo info = threadMXBean.getThreadInfo(threadId, 200);
        if (info == null) {
            throw new IllegalArgumentException("Thread not found: " + threadId);
        }
        Map<String, Object> row = new LinkedHashMap<String, Object>();
        row.put("id", info.getThreadId());
        row.put("name", info.getThreadName());
        row.put("state", String.valueOf(info.getThreadState()));
        row.put("blockedCount", info.getBlockedCount());
        row.put("blockedTimeMs", info.getBlockedTime());
        row.put("waitedCount", info.getWaitedCount());
        row.put("waitedTimeMs", info.getWaitedTime());
        row.put("lockName", info.getLockName());
        row.put("lockOwnerName", info.getLockOwnerName());
        row.put("lockOwnerId", info.getLockOwnerId());
        row.put("daemon", info.isDaemon());
        row.put("inNative", info.isInNative());
        row.put("suspended", info.isSuspended());
        row.put("stackTrace", stackTraceLines(info));
        if (threadMXBean.isThreadCpuTimeSupported()) {
            row.put("cpuTimeNs", threadMXBean.getThreadCpuTime(threadId));
            row.put("userTimeNs", threadMXBean.getThreadUserTime(threadId));
        }
        return row;
    }

    public byte[] threadDumpZip(long threadId) {
        ThreadInfo info = threadMXBean.getThreadInfo(threadId, Integer.MAX_VALUE);
        if (info == null) {
            throw new IllegalArgumentException("Thread not found: " + threadId);
        }
        String dumpText = buildThreadDumpText(info);
        String entryName = sanitizeFileName(info.getThreadName()) + ".thread-dump.txt";
        try {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            ZipOutputStream zos = new ZipOutputStream(baos);
            zos.putNextEntry(new ZipEntry(entryName));
            zos.write(dumpText.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.close();
            return baos.toByteArray();
        } catch (IOException e) {
            throw new RuntimeException("Failed to create thread dump zip", e);
        }
    }

    private String buildThreadDumpText(ThreadInfo info) {
        StringBuilder sb = new StringBuilder();
        sb.append("Thread Dump\n");
        sb.append("Generated: ").append(new Date()).append("\n\n");
        sb.append("\"").append(info.getThreadName()).append("\"");
        if (info.isDaemon()) sb.append(" daemon");
        sb.append(" prio=0 tid=").append(info.getThreadId()).append("\n");
        sb.append("   java.lang.Thread.State: ").append(info.getThreadState()).append("\n");
        if (info.getBlockedCount() > 0 || info.getWaitedCount() > 0) {
            sb.append("   Blocked: ").append(info.getBlockedCount())
              .append("  Blocked time: ").append(info.getBlockedTime()).append(" ms\n");
            sb.append("   Waited:  ").append(info.getWaitedCount())
              .append("  Waited time:  ").append(info.getWaitedTime()).append(" ms\n");
        }
        if (info.getLockName() != null) {
            sb.append("   Waiting on: ").append(info.getLockName()).append("\n");
        }
        if (info.getLockOwnerName() != null) {
            sb.append("   Lock owned by: \"").append(info.getLockOwnerName())
              .append("\" id=").append(info.getLockOwnerId()).append("\n");
        }
        if (info.isInNative()) sb.append("   (in native)\n");
        if (info.isSuspended()) sb.append("   (suspended)\n");
        if (threadMXBean.isThreadCpuTimeSupported()) {
            long cpuNs = threadMXBean.getThreadCpuTime(info.getThreadId());
            long userNs = threadMXBean.getThreadUserTime(info.getThreadId());
            if (cpuNs >= 0) {
                sb.append("   CPU: ").append(cpuNs / 1_000_000).append(" ms")
                  .append("  User: ").append(userNs / 1_000_000).append(" ms\n");
            }
        }
        sb.append("\n   Stack trace:\n");
        for (StackTraceElement element : info.getStackTrace()) {
            sb.append("      at ").append(element).append("\n");
        }
        // Locked monitors / synchronizers
        for (java.lang.management.MonitorInfo monitor : info.getLockedMonitors()) {
            sb.append("\n   Locked monitor: ").append(monitor.getClassName())
              .append("@").append(Integer.toHexString(monitor.getIdentityHashCode()))
              .append(" (depth=").append(monitor.getLockedStackDepth()).append(")\n");
        }
        for (java.lang.management.LockInfo sync : info.getLockedSynchronizers()) {
            sb.append("   Locked synchronizer: ").append(sync.getClassName())
              .append("@").append(Integer.toHexString(sync.getIdentityHashCode())).append("\n");
        }
        return sb.toString();
    }

    private static String sanitizeFileName(String name) {
        return name.replaceAll("[^a-zA-Z0-9._-]", "_");
    }

    public Map<String, Object> classesInfo() {
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("loadedClassCount", classLoadingMXBean.getLoadedClassCount());
        result.put("totalLoadedClassCount", classLoadingMXBean.getTotalLoadedClassCount());
        result.put("unloadedClassCount", classLoadingMXBean.getUnloadedClassCount());
        result.put("verbose", classLoadingMXBean.isVerbose());
        return result;
    }

    public Map<String, Object> setClassLoadingVerbose(boolean enabled) {
        classLoadingMXBean.setVerbose(enabled);
        return classesInfo();
    }

    public Map<String, Object> runGc() {
        memoryMXBean.gc();
        return memory();
    }

    public Map<String, Object> vmSummary() {
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        result.put("runtime", overview());
        result.put("inputArguments", runtimeMXBean.getInputArguments());
        result.put("classPath", runtimeMXBean.getClassPath());
        result.put("libraryPath", runtimeMXBean.getLibraryPath());
        result.put("bootClassPathSupported", runtimeMXBean.isBootClassPathSupported());
        if (runtimeMXBean.isBootClassPathSupported()) {
            result.put("bootClassPath", runtimeMXBean.getBootClassPath());
        }

        Map<String, Object> compilation = new LinkedHashMap<String, Object>();
        if (compilationMXBean != null) {
            compilation.put("name", compilationMXBean.getName());
            compilation.put("compilationTimeMonitoringSupported", compilationMXBean.isCompilationTimeMonitoringSupported());
            if (compilationMXBean.isCompilationTimeMonitoringSupported()) {
                compilation.put("totalCompilationTimeMs", compilationMXBean.getTotalCompilationTime());
            }
        }
        result.put("compilation", compilation);

        List<Map<String, Object>> gcs = new ArrayList<Map<String, Object>>();
        for (GarbageCollectorMXBean gc : ManagementFactory.getGarbageCollectorMXBeans()) {
            Map<String, Object> row = new LinkedHashMap<String, Object>();
            row.put("name", gc.getName());
            row.put("collectionCount", gc.getCollectionCount());
            row.put("collectionTimeMs", gc.getCollectionTime());
            row.put("memoryPoolNames", Arrays.asList(gc.getMemoryPoolNames()));
            gcs.add(row);
        }
        result.put("garbageCollectors", gcs);

        Map<String, String> props = new TreeMap<String, String>(runtimeMXBean.getSystemProperties());
        Map<String, String> envVars = new TreeMap<String, String>(System.getenv());
        Map<String, String> filteredSpringProps = new TreeMap<String, String>();
        for (Map.Entry<String, String> entry : springProperties.entrySet()) {
            String key = entry.getKey();
            if (props.containsKey(key) || envVars.containsKey(key)) {
                continue;
            }
            filteredSpringProps.put(key, entry.getValue());
        }
        result.put("systemProperties", props);
        result.put("environmentVariables", envVars);
        result.put("springProperties", filteredSpringProps);
        return result;
    }

    public Map<String, Object> mbeans() {
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        Map<String, List<String>> domains = new TreeMap<String, List<String>>();
        Set<ObjectName> names = mBeanServer.queryNames(null, null);
        for (ObjectName name : names) {
            String domain = name.getDomain();
            List<String> list = domains.get(domain);
            if (list == null) {
                list = new ArrayList<String>();
                domains.put(domain, list);
            }
            list.add(name.getCanonicalName());
        }
        for (Map.Entry<String, List<String>> entry : domains.entrySet()) {
            Collections.sort(entry.getValue());
        }
        result.put("domains", domains);
        result.put("count", names.size());
        return result;
    }

    public Map<String, Object> mbeanDetails(String encodedObjectName) {
        String objectName = decode(encodedObjectName);
        try {
            ObjectName name = new ObjectName(objectName);
            MBeanInfo info = mBeanServer.getMBeanInfo(name);

            Map<String, Object> result = new LinkedHashMap<String, Object>();
            result.put("objectName", name.getCanonicalName());
            result.put("className", info.getClassName());
            result.put("description", info.getDescription());
            result.put("attributes", attributeMetadata(name, info.getAttributes()));
            result.put("operations", operationMetadata(info.getOperations()));
            result.put("notifications", Arrays.asList(info.getNotifications()));
            return result;
        } catch (Exception ex) {
            throw new IllegalArgumentException("Unable to load MBean metadata for: " + objectName, ex);
        }
    }

    public Map<String, Object> readAttribute(String encodedObjectName, String attribute) {
        String objectName = decode(encodedObjectName);
        try {
            ObjectName name = new ObjectName(objectName);
            Object value = mBeanServer.getAttribute(name, attribute);
            Map<String, Object> result = new LinkedHashMap<String, Object>();
            result.put("objectName", name.getCanonicalName());
            result.put("attribute", attribute);
            result.put("value", toSerializable(value));
            return result;
        } catch (Exception ex) {
            throw new IllegalArgumentException("Unable to read attribute " + attribute + " for " + objectName, ex);
        }
    }

    public Map<String, Object> writeAttribute(String encodedObjectName, String attribute, AttributeWriteRequest request) {
        String objectName = decode(encodedObjectName);
        try {
            ObjectName name = new ObjectName(objectName);
            Object converted = convert(request.getValue(), request.getType());
            mBeanServer.setAttribute(name, new Attribute(attribute, converted));
            return readAttribute(encodedObjectName, attribute);
        } catch (Exception ex) {
            throw new IllegalArgumentException("Unable to write attribute " + attribute + " for " + objectName, ex);
        }
    }

    public Map<String, Object> invokeOperation(String encodedObjectName, String operation, OperationInvokeRequest request) {
        String objectName = decode(encodedObjectName);
        try {
            ObjectName name = new ObjectName(objectName);
            List<Object> rawArgs = request.getArguments() == null ? Collections.emptyList() : request.getArguments();
            List<String> signature = request.getSignature() == null ? Collections.<String>emptyList() : request.getSignature();

            Object[] args = new Object[rawArgs.size()];
            String[] sig;
            if (signature.isEmpty()) {
                // If signature is omitted we treat all args as String values, matching common JMX patterns.
                sig = new String[rawArgs.size()];
                for (int i = 0; i < rawArgs.size(); i++) {
                    sig[i] = String.class.getName();
                    args[i] = String.valueOf(rawArgs.get(i));
                }
            } else {
                sig = signature.toArray(new String[0]);
                for (int i = 0; i < rawArgs.size(); i++) {
                    String type = i < sig.length ? sig[i] : String.class.getName();
                    args[i] = convert(rawArgs.get(i), type);
                }
            }

            Object value = mBeanServer.invoke(name, operation, args, sig);
            Map<String, Object> result = new LinkedHashMap<String, Object>();
            result.put("objectName", name.getCanonicalName());
            result.put("operation", operation);
            result.put("value", toSerializable(value));
            return result;
        } catch (Exception ex) {
            throw new IllegalArgumentException("Unable to invoke operation " + operation + " for " + objectName, ex);
        }
    }

    public Map<String, Object> evaluateMBeanExpression(String encodedObjectName, String expression) {
        Map<String, Object> result = new LinkedHashMap<String, Object>();
        String objectName = decode(encodedObjectName);
        result.put("objectName", objectName);
        result.put("expression", expression);

        if (expression == null || expression.trim().isEmpty()) {
            result.put("error", "Expression is empty");
            return result;
        }

        try {
            ObjectName name = new ObjectName(objectName);
            if (!mBeanServer.isRegistered(name)) {
                throw new IllegalArgumentException("MBean not found: " + objectName);
            }
            Binding binding = new Binding();
            binding.setVariable("bean", new GroovyBoundMBean(name, mBeanServer));
            GroovyShell shell = new GroovyShell(binding);
            Object value = shell.evaluate(expression);
            Object serializable = toSerializable(value);
            result.put("value", serializable);
            result.put("result", serializable == null ? "null" : String.valueOf(serializable));
        } catch (Exception ex) {
            String message = ex.getMessage() == null ? ex.toString() : ex.getMessage();
            result.put("error", message);
        }
        return result;
    }

    private List<Map<String, Object>> attributeMetadata(ObjectName name, MBeanAttributeInfo[] infos) {
        List<Map<String, Object>> attributes = new ArrayList<Map<String, Object>>();
        List<String> names = Arrays.stream(infos).map(MBeanAttributeInfo::getName).collect(Collectors.toList());

        AttributeList values = new AttributeList();
        try {
            values = mBeanServer.getAttributes(name, names.toArray(new String[0]));
        } catch (Exception ignored) {
            // Individual attributes may still be read below.
        }

        Map<String, Object> loaded = new LinkedHashMap<String, Object>();
        for (Object item : values) {
            if (item instanceof Attribute) {
                Attribute attr = (Attribute) item;
                loaded.put(attr.getName(), toSerializable(attr.getValue()));
            }
        }

        for (MBeanAttributeInfo info : infos) {
            Map<String, Object> row = new LinkedHashMap<String, Object>();
            row.put("name", info.getName());
            row.put("type", info.getType());
            row.put("description", info.getDescription());
            row.put("readable", info.isReadable());
            row.put("writable", info.isWritable());
            row.put("is", info.isIs());
            if (info.isReadable()) {
                if (!loaded.containsKey(info.getName())) {
                    try {
                        loaded.put(info.getName(), toSerializable(mBeanServer.getAttribute(name, info.getName())));
                    } catch (Exception ex) {
                        loaded.put(info.getName(), "<error: " + ex.getClass().getSimpleName() + ">");
                    }
                }
                row.put("value", loaded.get(info.getName()));
            }
            attributes.add(row);
        }
        return attributes;
    }

    private List<Map<String, Object>> operationMetadata(MBeanOperationInfo[] infos) {
        List<Map<String, Object>> operations = new ArrayList<Map<String, Object>>();
        for (MBeanOperationInfo info : infos) {
            Map<String, Object> row = new LinkedHashMap<String, Object>();
            row.put("name", info.getName());
            row.put("description", info.getDescription());
            row.put("returnType", info.getReturnType());
            row.put("impact", info.getImpact());

            List<Map<String, Object>> parameters = new ArrayList<Map<String, Object>>();
            for (MBeanParameterInfo parameterInfo : info.getSignature()) {
                Map<String, Object> parameter = new LinkedHashMap<String, Object>();
                parameter.put("name", parameterInfo.getName());
                parameter.put("description", parameterInfo.getDescription());
                parameter.put("type", parameterInfo.getType());
                parameters.add(parameter);
            }
            row.put("parameters", parameters);
            operations.add(row);
        }
        return operations;
    }

    private long asLong(Object value) {
        if (value instanceof Number) {
            return ((Number) value).longValue();
        }
        return 0L;
    }

    private List<String> stackTraceLines(ThreadInfo info) {
        List<String> lines = new ArrayList<String>();
        for (StackTraceElement element : info.getStackTrace()) {
            lines.add(String.valueOf(element));
        }
        return lines;
    }

    private List<Long> toLongList(long[] values) {
        List<Long> result = new ArrayList<Long>();
        for (long value : values) {
            result.add(value);
        }
        return result;
    }

    private Map<String, Object> memoryUsageMap(MemoryUsage usage) {
        if (usage == null) {
            return null;
        }
        Map<String, Object> map = new LinkedHashMap<String, Object>();
        map.put("init", usage.getInit());
        map.put("used", usage.getUsed());
        map.put("committed", usage.getCommitted());
        map.put("max", usage.getMax());
        return map;
    }

    private String decode(String encoded) {
        return URLDecoder.decode(encoded, StandardCharsets.UTF_8);
    }

    private String resolvePid(String runtimeName) {
        if (runtimeName == null) {
            return "unknown";
        }
        int idx = runtimeName.indexOf('@');
        return idx > 0 ? runtimeName.substring(0, idx) : runtimeName;
    }

    private Object optionalProcessCpuLoad() {
        try {
            Class<?> type = Class.forName("com.sun.management.OperatingSystemMXBean");
            if (!type.isInstance(operatingSystemMXBean)) {
                return null;
            }
            Object value = type.getMethod("getProcessCpuLoad").invoke(operatingSystemMXBean);
            if (value instanceof Double) {
                double cpu = (Double) value;
                return cpu < 0.0d ? null : cpu;
            }
            return value;
        } catch (Exception ignored) {
            return null;
        }
    }

    private Object toSerializable(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Number || value instanceof Boolean || value instanceof String || value instanceof Map<?, ?>) {
            return value;
        }
        if (value instanceof ObjectName) {
            return ((ObjectName) value).getCanonicalName();
        }
        if (value instanceof Date) {
            return ((Date) value).getTime();
        }
        if (value.getClass().isArray()) {
            int length = java.lang.reflect.Array.getLength(value);
            List<Object> items = new ArrayList<Object>(length);
            for (int i = 0; i < length; i++) {
                items.add(toSerializable(java.lang.reflect.Array.get(value, i)));
            }
            return items;
        }
        if (value instanceof Collection<?>) {
            List<Object> items = new ArrayList<Object>();
            for (Object item : (Collection<?>) value) {
                items.add(toSerializable(item));
            }
            return items;
        }
        if (value instanceof DynamicMBean) {
            return value.getClass().getName();
        }
        return String.valueOf(value);
    }

    private Object convert(Object value, String typeName) {
        if (typeName == null || String.class.getName().equals(typeName)) {
            return value == null ? null : String.valueOf(value);
        }
        if (value == null) {
            return null;
        }
        String text = String.valueOf(value);
        if ("int".equals(typeName) || Integer.class.getName().equals(typeName)) {
            return Integer.valueOf(text);
        }
        if ("long".equals(typeName) || Long.class.getName().equals(typeName)) {
            return Long.valueOf(text);
        }
        if ("double".equals(typeName) || Double.class.getName().equals(typeName)) {
            return Double.valueOf(text);
        }
        if ("float".equals(typeName) || Float.class.getName().equals(typeName)) {
            return Float.valueOf(text);
        }
        if ("short".equals(typeName) || Short.class.getName().equals(typeName)) {
            return Short.valueOf(text);
        }
        if ("byte".equals(typeName) || Byte.class.getName().equals(typeName)) {
            return Byte.valueOf(text);
        }
        if ("boolean".equals(typeName) || Boolean.class.getName().equals(typeName)) {
            return Boolean.valueOf(text);
        }
        if ("char".equals(typeName) || Character.class.getName().equals(typeName)) {
            return text.isEmpty() ? null : text.charAt(0);
        }
        if (ObjectName.class.getName().equals(typeName)) {
            try {
                return new ObjectName(text);
            } catch (Exception ex) {
                throw new IllegalArgumentException("Invalid ObjectName: " + text, ex);
            }
        }
        return value;
    }

    public static final class AttributeWriteRequest {
        private Object value;
        private String type;

        public Object getValue() {
            return value;
        }

        public void setValue(Object value) {
            this.value = value;
        }

        public String getType() {
            return type;
        }

        public void setType(String type) {
            this.type = type;
        }
    }

    public static final class OperationInvokeRequest {
        private List<Object> arguments;
        private List<String> signature;

        public List<Object> getArguments() {
            return arguments;
        }

        public void setArguments(List<Object> arguments) {
            this.arguments = arguments;
        }

        public List<String> getSignature() {
            return signature;
        }

        public void setSignature(List<String> signature) {
            this.signature = signature;
        }
    }

    private static final class GroovyBoundMBean extends GroovyObjectSupport {
        private final ObjectName objectName;
        private final MBeanServer server;

        private GroovyBoundMBean(ObjectName objectName, MBeanServer server) {
            this.objectName = objectName;
            this.server = server;
        }

        public String getObjectName() {
            return objectName.getCanonicalName();
        }

        @Override
        public Object getProperty(String property) {
            if ("class".equals(property)) {
                return getClass();
            }
            if ("metaClass".equals(property)) {
                return super.getMetaClass();
            }
            try {
                return server.getAttribute(objectName, property);
            } catch (Exception ex) {
                throw new MissingPropertyException(property, GroovyBoundMBean.class);
            }
        }

        public Object getAttribute(String name) {
            try {
                return server.getAttribute(objectName, name);
            } catch (Exception ex) {
                throw new IllegalArgumentException("Unable to read attribute " + name + " for " + objectName.getCanonicalName(), ex);
            }
        }

        public Object invoke(String operation, Object... args) {
            try {
                Object[] actualArgs = args == null ? new Object[0] : args;
                String[] signature = new String[actualArgs.length];
                for (int i = 0; i < actualArgs.length; i++) {
                    Object arg = actualArgs[i];
                    signature[i] = arg == null ? String.class.getName() : arg.getClass().getName();
                }
                return server.invoke(objectName, operation, actualArgs, signature);
            } catch (Exception ex) {
                throw new IllegalArgumentException("Unable to invoke operation " + operation + " for " + objectName.getCanonicalName(), ex);
            }
        }

        @Override
        public Object invokeMethod(String name, Object args) {
            if ("getAttribute".equals(name) || "invoke".equals(name) || "getObjectName".equals(name)) {
                return super.invokeMethod(name, args);
            }

            Object[] actualArgs;
            if (args instanceof Object[]) {
                actualArgs = (Object[]) args;
            } else if (args == null) {
                actualArgs = new Object[0];
            } else {
                actualArgs = new Object[]{args};
            }
            return invoke(name, actualArgs);
        }

        @Override
        public String toString() {
            return "GroovyBoundMBean(" + objectName.getCanonicalName() + ")";
        }
    }
}

