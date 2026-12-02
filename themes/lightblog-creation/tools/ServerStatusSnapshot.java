import com.sun.management.OperatingSystemMXBean;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.OptionalInt;
import java.util.StringJoiner;

/** Writes the public About page metrics for an explicitly selected local Halo process. */
public class ServerStatusSnapshot {
    private static final double MEBIBYTE = 1024.0 * 1024;

    public static void main(String[] args) throws IOException, InterruptedException {
        boolean watch = args.length == 3 && "--watch".equals(args[2]);
        if (args.length != 2 && !watch) {
            throw new IllegalArgumentException("Usage: java ServerStatusSnapshot.java HALO_PID OUTPUT_JSON [--watch]");
        }
        long pid = Long.parseLong(args[0]);
        if (pid <= 0) {
            throw new IllegalArgumentException("HALO_PID must be positive");
        }
        Path output = Path.of(args[1]).toAbsolutePath().normalize();
        var process = ProcessHandle.of(pid).filter(ProcessHandle::isAlive);
        var os = (OperatingSystemMXBean) ManagementFactory.getOperatingSystemMXBean();
        if (process.isPresent()) {
            os.getCpuLoad();
            Thread.sleep(500);
        }
        do {
            var running = process.filter(ProcessHandle::isAlive);
            writeSnapshot(output, os, running.orElse(null));
            if (!watch || running.isEmpty()) {
                return;
            }
            Thread.sleep(5000);
        } while (true);
    }

    private static void writeSnapshot(Path output, OperatingSystemMXBean os, ProcessHandle halo) throws IOException {
        var fields = new StringJoiner(",", "{", "}\n");
        if (halo != null) {
            fields.add("\"status\":\"online\"");
            appendMetrics(fields, os, halo);
        } else {
            fields.add("\"status\":\"offline\"");
        }
        fields.add("\"serverTime\":\"" + Instant.now().truncatedTo(ChronoUnit.SECONDS) + "\"");
        Path directory = output.getParent();
        Path temp = Files.getFileStore(directory).supportsFileAttributeView("posix")
                ? Files.createTempFile(directory, ".halo-status-", ".tmp",
                        PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-r--r--")))
                : Files.createTempFile(directory, ".halo-status-", ".tmp");
        try {
            Files.writeString(temp, fields.toString(), StandardCharsets.UTF_8);
            Files.move(temp, output, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(temp);
        }
    }

    private static void appendMetrics(StringJoiner fields, OperatingSystemMXBean os, ProcessHandle halo) {
        double cpuLoad = os.getCpuLoad();
        if (Double.isFinite(cpuLoad) && cpuLoad >= 0 && cpuLoad <= 1) {
            fields.add("\"cpuPercent\":" + Math.round(cpuLoad * 1000) / 10.0);
        }
        fields.add("\"cpuCores\":" + os.getAvailableProcessors());
        long total = os.getTotalMemorySize();
        long free = os.getFreeMemorySize();
        if (total > 0 && free >= 0 && free <= total) {
            long used = total - free;
            fields.add("\"memory\":{\"source\":\"system\",\"usedMB\":" + Math.round(used / MEBIBYTE)
                    + ",\"totalMB\":" + Math.round(total / MEBIBYTE)
                    + ",\"usedRatio\":" + (double) used / total + "}");
        }
        halo.info().startInstant().ifPresent(start -> {
            long seconds = Math.max(0, Duration.between(start, Instant.now()).toSeconds());
            fields.add("\"uptimeSecs\":" + seconds);
            fields.add("\"uptime\":\"" + uptime(seconds) + "\"");
        });
        systemThreadCount(halo.pid()).ifPresent(value -> fields.add("\"threads\":" + value));
        String osName = os.getName();
        String platform = osName.startsWith("Windows") ? "Windows" : switch (osName) {
            case "Linux" -> "Linux";
            case "Mac OS X" -> "macOS";
            default -> "Other";
        };
        fields.add("\"os\":\"" + platform + "\"");
        String arch = os.getArch();
        if (arch.matches("[A-Za-z0-9_-]+")) {
            fields.add("\"arch\":\"" + arch + "\"");
        }
        fields.add("\"runtime\":\"Java " + Runtime.version().feature() + "\"");
    }

    private static OptionalInt systemThreadCount(long pid) {
        Path status = Path.of("/proc", Long.toString(pid), "status");
        try {
            return Files.readAllLines(status).stream().filter(line -> line.startsWith("Threads:"))
                    .map(line -> line.substring("Threads:".length()).strip())
                    .mapToInt(Integer::parseInt)
                    .findFirst();
        } catch (IOException | NumberFormatException ignored) {
            return OptionalInt.empty();
        }
    }

    private static String uptime(long seconds) {
        long minutes = seconds / 60;
        long hours = minutes / 60;
        if (minutes == 0) {
            return seconds + " 秒";
        }
        if (hours == 0) {
            return minutes + " 分钟";
        }
        if (hours < 24) {
            return hours + " 小时 " + minutes % 60 + " 分";
        }
        long days = hours / 24;
        long remainingHours = hours % 24;
        return days + " 天" + (remainingHours == 0 ? "" : " " + remainingHours + " 小时");
    }
}
