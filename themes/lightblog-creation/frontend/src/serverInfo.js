const labels = ["status", "os", "arch", "uptime", "vendor", "region", "runtime", "goVersion", "serverTime"];
const counters = ["cpuCores", "threads", "goroutines", "uptimeSecs"];
const validLabel = value => value == null || typeof value === "string";
const validNumber = (value, max = Infinity) => value == null ||
  (Number.isFinite(value) && value >= 0 && value <= max);

export function validateServerInfo(data) {
  const memory = data?.memory;
  const validMemory = memory == null || (
    typeof memory === "object" && !Array.isArray(memory) &&
    validLabel(memory.source) && validNumber(memory.usedRatio, 1) &&
    validNumber(memory.usedMB) && validNumber(memory.totalMB) &&
    !(memory.usedMB != null && memory.totalMB != null && memory.usedMB > memory.totalMB)
  );
  if (typeof data?.status !== "string" || !data.status.trim() ||
      labels.some(key => !validLabel(data[key])) ||
      counters.some(key => !validNumber(data[key])) ||
      !validNumber(data.cpuPercent, 100) || !validMemory) {
    throw new Error("服务器状态数据格式无效");
  }
  return data;
}
