const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');

const GATEWAY_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.ACCESS_WIFI_STATE',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
];

function ensurePermissionsAndService(androidManifest) {
  const manifest = androidManifest.manifest;
  if (!manifest['uses-permission']) {
    manifest['uses-permission'] = [];
  }
  const existingPerms = new Set(
    manifest['uses-permission'].map((p) => p?.$?.['android:name']).filter(Boolean),
  );
  for (const perm of GATEWAY_PERMISSIONS) {
    if (!existingPerms.has(perm)) {
      manifest['uses-permission'].push({ $: { 'android:name': perm } });
    }
  }

  const app = manifest.application && manifest.application[0];
  if (app) {
    app.$ = app.$ || {};
    app.$['android:usesCleartextTraffic'] = 'true';

    // Service: keep running when app task is swiped away from recents
    app.service = app.service || [];
    const svcName = '.gateway.LocalGatewayService';
    const existingSvc = app.service.find((s) => s?.$?.['android:name'] === svcName);
    if (existingSvc) {
      existingSvc.$ = {
        ...existingSvc.$,
        'android:name': svcName,
        'android:exported': 'false',
        'android:stopWithTask': 'false',
        'android:foregroundServiceType': 'dataSync',
      };
    } else {
      app.service.push({
        $: {
          'android:name': svcName,
          'android:exported': 'false',
          'android:stopWithTask': 'false',
          'android:foregroundServiceType': 'dataSync',
        },
      });
    }

    // Receivers: boot/package-replace recovery & low-power daily check-in alarm
    app.receiver = app.receiver || [];
    const bootReceiverName = '.gateway.GatewayBootReceiver';
    if (!app.receiver.some((r) => r?.$?.['android:name'] === bootReceiverName)) {
      app.receiver.push({
        $: {
          'android:name': bootReceiverName,
          'android:enabled': 'true',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [
              { $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } },
              { $: { 'android:name': 'android.intent.action.MY_PACKAGE_REPLACED' } },
              { $: { 'android:name': 'android.intent.action.QUICKBOOT_POWERON' } },
            ],
          },
        ],
      });
    }

    const checkinReceiverName = '.gateway.DailyCheckinReceiver';
    if (!app.receiver.some((r) => r?.$?.['android:name'] === checkinReceiverName)) {
      app.receiver.push({
        $: {
          'android:name': checkinReceiverName,
          'android:enabled': 'true',
          'android:exported': 'false',
        },
      });
    }
  }
  return androidManifest;
}

function patchMainApplication(contents, packageName) {
  const importLine = `import ${packageName}.gateway.LocalGatewayPackage`;
  let out = contents;

  // Kotlin MainApplication
  if (out.includes('class MainApplication')) {
    if (!out.includes(importLine)) {
      out = out.replace(
        new RegExp(`(package\\s+${packageName.replace(/\./g, '\\.')}[^\\n]*\\n)`),
        `$1${importLine}\n`,
      );
    }
    if (!out.includes('LocalGatewayPackage()')) {
      if (out.includes('PackageList(this).packages.apply {')) {
        out = out.replace(
          'PackageList(this).packages.apply {',
          'PackageList(this).packages.apply {\n              add(LocalGatewayPackage())',
        );
      } else if (out.includes('val packages = PackageList(this).packages')) {
        out = out.replace(
          'val packages = PackageList(this).packages',
          'val packages = PackageList(this).packages.apply { add(LocalGatewayPackage()) }',
        );
      }
    }
    return out;
  }

  // Fallback for Java MainApplication
  const javaImport = `import ${packageName}.gateway.LocalGatewayPackage;`;
  if (!out.includes(javaImport)) {
    out = out.replace(
      new RegExp(`(package\\s+${packageName.replace(/\./g, '\\.')};\\s*\\n)`),
      `$1${javaImport}\n`,
    );
  }
  if (!out.includes('new LocalGatewayPackage()')) {
    out = out.replace(
      'return packages;',
      'packages.add(new LocalGatewayPackage());\n      return packages;',
    );
  }
  return out;
}

function buildPrefsKt(packageName) {
  return `package ${packageName}.gateway

import android.content.Context
import android.content.SharedPreferences

/**
 * Synchronous persistent storage backed by SharedPreferences using commit()
 * so API keys, accounts backup, and gateway settings survive app force-stop
 * and device reboot reliably.
 */
object LocalGatewayPrefs {
    private const val PREFS_NAME = "workbuddy_persistent_prefs"
    private const val KEY_GATEWAY_ENABLED = "gateway_enabled"
    private const val KEY_GATEWAY_PORT = "gateway_port"
    private const val KEY_GATEWAY_HOST = "gateway_host"
    private const val KEY_DAILY_CHECKIN_ENABLED = "daily_checkin_enabled"
    private const val KEY_DAILY_CHECKIN_HOUR = "daily_checkin_hour"
    private const val KEY_VALUE_PREFIX = "kv_"

    private fun prefs(ctx: Context): SharedPreferences =
        ctx.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun getGatewayEnabled(ctx: Context): Boolean =
        prefs(ctx).getBoolean(KEY_GATEWAY_ENABLED, true)

    fun setGatewayEnabled(ctx: Context, enabled: Boolean): Boolean =
        prefs(ctx).edit().putBoolean(KEY_GATEWAY_ENABLED, enabled).commit()

    fun getGatewayPort(ctx: Context): Int =
        prefs(ctx).getInt(KEY_GATEWAY_PORT, 7864)

    fun setGatewayPort(ctx: Context, port: Int): Boolean =
        prefs(ctx).edit().putInt(KEY_GATEWAY_PORT, port).commit()

    fun getGatewayHost(ctx: Context): String =
        prefs(ctx).getString(KEY_GATEWAY_HOST, "127.0.0.1") ?: "127.0.0.1"

    fun setGatewayHost(ctx: Context, host: String): Boolean =
        prefs(ctx).edit().putString(KEY_GATEWAY_HOST, host.ifBlank { "127.0.0.1" }).commit()

    fun getDailyCheckinEnabled(ctx: Context): Boolean =
        prefs(ctx).getBoolean(KEY_DAILY_CHECKIN_ENABLED, true)

    fun setDailyCheckinEnabled(ctx: Context, enabled: Boolean): Boolean =
        prefs(ctx).edit().putBoolean(KEY_DAILY_CHECKIN_ENABLED, enabled).commit()

    fun getDailyCheckinHour(ctx: Context): Int =
        prefs(ctx).getInt(KEY_DAILY_CHECKIN_HOUR, 8)

    fun setDailyCheckinHour(ctx: Context, hour: Int): Boolean =
        prefs(ctx).edit().putInt(KEY_DAILY_CHECKIN_HOUR, hour.coerceIn(0, 23)).commit()

    fun getValue(ctx: Context, key: String): String? =
        prefs(ctx).getString(KEY_VALUE_PREFIX + key, null)

    fun setValue(ctx: Context, key: String, value: String): Boolean =
        prefs(ctx).edit().putString(KEY_VALUE_PREFIX + key, value).commit()

    fun removeValue(ctx: Context, key: String): Boolean =
        prefs(ctx).edit().remove(KEY_VALUE_PREFIX + key).commit()
}
`;
}

function buildHttpServerKt(packageName) {
  return `package ${packageName}.gateway

import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.nio.charset.StandardCharsets
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

data class IncomingHttpRequest(
    val requestId: String,
    val method: String,
    val path: String,
    val query: String,
    val headers: Map<String, String>,
    val body: String,
    val remoteIp: String
)

private class PendingHttpResponse(
    val output: OutputStream
) {
    val latch = CountDownLatch(1)
    private val headerSent = AtomicBoolean(false)
    private val closed = AtomicBoolean(false)
    private var chunkedMode = false

    @Synchronized
    fun sendFull(statusCode: Int, extraHeaders: Map<String, String>, bodyStr: String) {
        if (closed.get()) return
        if (!headerSent.compareAndSet(false, true)) {
            endStream()
            return
        }
        try {
            val bodyBytes = bodyStr.toByteArray(StandardCharsets.UTF_8)
            val sb = StringBuilder()
            sb.append("HTTP/1.1 ").append(statusCode).append(" ").append(reasonPhrase(statusCode)).append("\\r\\n")
            sb.append("Access-Control-Allow-Origin: *\\r\\n")
            sb.append("Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS\\r\\n")
            sb.append("Access-Control-Allow-Headers: *\\r\\n")
            sb.append("Connection: close\\r\\n")
            var hasContentType = false
            for ((k, v) in extraHeaders) {
                if (k.equals("content-length", ignoreCase = true) ||
                    k.equals("connection", ignoreCase = true) ||
                    k.equals("transfer-encoding", ignoreCase = true) ||
                    k.lowercase().startsWith("access-control-")
                ) continue
                if (k.equals("content-type", ignoreCase = true)) hasContentType = true
                sb.append(k).append(": ").append(v).append("\\r\\n")
            }
            if (!hasContentType) {
                sb.append("Content-Type: application/json; charset=utf-8\\r\\n")
            }
            sb.append("Content-Length: ").append(bodyBytes.size).append("\\r\\n")
            sb.append("\\r\\n")
            output.write(sb.toString().toByteArray(StandardCharsets.UTF_8))
            output.write(bodyBytes)
            output.flush()
        } catch (_: IOException) {
            // client disconnected
        } finally {
            closed.set(true)
            latch.countDown()
        }
    }

    @Synchronized
    fun startStream(statusCode: Int, extraHeaders: Map<String, String>) {
        if (closed.get() || !headerSent.compareAndSet(false, true)) return
        try {
            chunkedMode = true
            val sb = StringBuilder()
            sb.append("HTTP/1.1 ").append(statusCode).append(" ").append(reasonPhrase(statusCode)).append("\\r\\n")
            sb.append("Access-Control-Allow-Origin: *\\r\\n")
            sb.append("Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS\\r\\n")
            sb.append("Access-Control-Allow-Headers: *\\r\\n")
            sb.append("Transfer-Encoding: chunked\\r\\n")
            sb.append("Connection: close\\r\\n")
            var hasContentType = false
            for ((k, v) in extraHeaders) {
                if (k.equals("content-length", ignoreCase = true) ||
                    k.equals("connection", ignoreCase = true) ||
                    k.equals("transfer-encoding", ignoreCase = true) ||
                    k.lowercase().startsWith("access-control-")
                ) continue
                if (k.equals("content-type", ignoreCase = true)) hasContentType = true
                sb.append(k).append(": ").append(v).append("\\r\\n")
            }
            if (!hasContentType) {
                sb.append("Content-Type: text/event-stream; charset=utf-8\\r\\n")
            }
            sb.append("Cache-Control: no-cache\\r\\n")
            sb.append("X-Accel-Buffering: no\\r\\n")
            sb.append("\\r\\n")
            output.write(sb.toString().toByteArray(StandardCharsets.UTF_8))
            output.flush()
        } catch (_: IOException) {
            closed.set(true)
            latch.countDown()
        }
    }

    @Synchronized
    fun writeChunk(chunk: String) {
        if (closed.get() || !chunkedMode || chunk.isEmpty()) return
        try {
            val bytes = chunk.toByteArray(StandardCharsets.UTF_8)
            val prefix = (bytes.size.toString(16) + "\\r\\n").toByteArray(StandardCharsets.US_ASCII)
            output.write(prefix)
            output.write(bytes)
            output.write("\\r\\n".toByteArray(StandardCharsets.US_ASCII))
            output.flush()
        } catch (_: IOException) {
            closed.set(true)
            latch.countDown()
        }
    }

    @Synchronized
    fun endStream() {
        if (closed.get()) return
        try {
            if (chunkedMode) {
                output.write("0\\r\\n\\r\\n".toByteArray(StandardCharsets.US_ASCII))
                output.flush()
            }
        } catch (_: IOException) {
            // client closed
        } finally {
            closed.set(true)
            latch.countDown()
        }
    }

    fun isHeaderSent(): Boolean = headerSent.get()
}

private fun reasonPhrase(code: Int): String = when (code) {
    200 -> "OK"
    201 -> "Created"
    204 -> "No Content"
    400 -> "Bad Request"
    401 -> "Unauthorized"
    403 -> "Forbidden"
    404 -> "Not Found"
    405 -> "Method Not Allowed"
    413 -> "Payload Too Large"
    429 -> "Too Many Requests"
    500 -> "Internal Server Error"
    502 -> "Bad Gateway"
    503 -> "Service Unavailable"
    504 -> "Gateway Timeout"
    else -> "OK"
}

class LocalGatewayHttpServer {
    private val running = AtomicBoolean(false)
    private val activeConnections = AtomicInteger(0)
    private val totalRequests = AtomicInteger(0)
    private val pending = ConcurrentHashMap<String, PendingHttpResponse>()

    @Volatile private var serverSocket: ServerSocket? = null
    @Volatile private var acceptThread: Thread? = null
    @Volatile private var workerPool: ExecutorService? = null
    @Volatile private var currentPort: Int = 7864
    @Volatile private var startedAtMs: Long = 0L
    @Volatile private var onRequestCallback: ((IncomingHttpRequest) -> Unit)? = null

    fun setRequestHandler(handler: ((IncomingHttpRequest) -> Unit)?) {
        onRequestCallback = handler
    }

    @Synchronized
    fun start(port: Int) {
        if (running.get() && currentPort == port && serverSocket != null && !serverSocket!!.isClosed) {
            return
        }
        stop()

        val sock = ServerSocket()
        sock.reuseAddress = true
        sock.bind(InetSocketAddress("0.0.0.0", port), 64)

        serverSocket = sock
        currentPort = port
        startedAtMs = System.currentTimeMillis()
        running.set(true)

        // Low-power elastic pool: shrinks to 0 idle worker threads after 45s
        val pool = ThreadPoolExecutor(
            1, 6, 45L, TimeUnit.SECONDS,
            LinkedBlockingQueue(64),
            ThreadPoolExecutor.AbortPolicy()
        ).apply { allowCoreThreadTimeOut(true) }
        workerPool = pool

        val thread = Thread({
            while (running.get()) {
                try {
                    val client = sock.accept()
                    try {
                        pool.execute { handleClient(client) }
                    } catch (_: RejectedExecutionException) {
                        try {
                            PendingHttpResponse(client.getOutputStream()).sendFull(
                                503,
                                emptyMap(),
                                "{\\"error\\":{\\"message\\":\\"Gateway busy, please retry\\",\\"type\\":\\"server_error\\"}}"
                            )
                        } catch (_: Throwable) {
                        } finally {
                            try {
                                client.close()
                            } catch (_: IOException) {
                            }
                        }
                    }
                } catch (_: IOException) {
                    if (!running.get()) break
                }
            }
        }, "wb-local-gateway-accept-$port")
        thread.isDaemon = true
        acceptThread = thread
        thread.start()
    }

    @Synchronized
    fun stop() {
        running.set(false)
        try {
            serverSocket?.close()
        } catch (_: IOException) {
        }
        serverSocket = null

        for ((id, resp) in pending) {
            pending.remove(id)
            if (!resp.isHeaderSent()) {
                resp.sendFull(
                    503,
                    emptyMap(),
                    "{\\"error\\":{\\"message\\":\\"Gateway server stopped\\",\\"type\\":\\"server_error\\"}}"
                )
            } else {
                resp.endStream()
            }
        }

        try {
            workerPool?.shutdownNow()
        } catch (_: Throwable) {
        }
        workerPool = null
        acceptThread = null
    }

    fun isRunning(): Boolean = running.get() && serverSocket != null && !serverSocket!!.isClosed
    fun getPort(): Int = currentPort
    fun getStartedAt(): Long = startedAtMs
    fun getActiveConnections(): Int = activeConnections.get()
    fun getTotalRequests(): Int = totalRequests.get()

    fun sendResponse(requestId: String, statusCode: Int, headersJson: String?, body: String) {
        val resp = pending.remove(requestId) ?: return
        resp.sendFull(statusCode, parseHeadersJson(headersJson), body)
    }

    fun startStream(requestId: String, statusCode: Int, headersJson: String?) {
        val resp = pending[requestId] ?: return
        resp.startStream(statusCode, parseHeadersJson(headersJson))
    }

    fun writeStreamChunk(requestId: String, chunk: String) {
        val resp = pending[requestId] ?: return
        resp.writeChunk(chunk)
    }

    fun endStream(requestId: String) {
        val resp = pending.remove(requestId) ?: return
        resp.endStream()
    }

    private fun parseHeadersJson(headersJson: String?): Map<String, String> {
        if (headersJson.isNullOrBlank()) return emptyMap()
        val map = LinkedHashMap<String, String>()
        try {
            val obj = JSONObject(headersJson)
            val keys = obj.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                map[k] = obj.optString(k, "")
            }
        } catch (_: Throwable) {
        }
        return map
    }

    private fun handleClient(socket: Socket) {
        activeConnections.incrementAndGet()
        try {
            socket.soTimeout = 30_000
            socket.tcpNoDelay = true
            val input = BufferedInputStream(socket.getInputStream(), 16 * 1024)
            val output = socket.getOutputStream()

            val requestLine = readAsciiLine(input, 8192) ?: return
            if (requestLine.isBlank()) return
            val parts = requestLine.split(" ")
            if (parts.size < 2) return
            val method = parts[0].trim().uppercase()
            val rawTarget = parts[1].trim()

            val qIdx = rawTarget.indexOf('?')
            val path = if (qIdx >= 0) rawTarget.substring(0, qIdx) else rawTarget
            val query = if (qIdx >= 0) rawTarget.substring(qIdx + 1) else ""

            val headers = LinkedHashMap<String, String>()
            var headerBytes = 0
            while (true) {
                val line = readAsciiLine(input, 16384) ?: break
                if (line.isEmpty()) break
                headerBytes += line.length
                if (headerBytes > 65536) {
                    PendingHttpResponse(output).sendFull(
                        413,
                        emptyMap(),
                        "{\\"error\\":{\\"message\\":\\"Request headers too large\\"}}"
                    )
                    return
                }
                val colon = line.indexOf(':')
                if (colon > 0) {
                    val key = line.substring(0, colon).trim().lowercase()
                    val value = line.substring(colon + 1).trim()
                    headers[key] = value
                }
            }

            if (method == "OPTIONS") {
                val preflight = StringBuilder()
                    .append("HTTP/1.1 204 No Content\\r\\n")
                    .append("Access-Control-Allow-Origin: *\\r\\n")
                    .append("Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS\\r\\n")
                    .append("Access-Control-Allow-Headers: *\\r\\n")
                    .append("Access-Control-Max-Age: 86400\\r\\n")
                    .append("Content-Length: 0\\r\\n")
                    .append("Connection: close\\r\\n\\r\\n")
                    .toString()
                output.write(preflight.toByteArray(StandardCharsets.US_ASCII))
                output.flush()
                return
            }

            if (headers["expect"]?.lowercase()?.contains("100-continue") == true) {
                output.write("HTTP/1.1 100 Continue\\r\\n\\r\\n".toByteArray(StandardCharsets.US_ASCII))
                output.flush()
            }

            val body = readRequestBody(input, headers)
            val rawRemoteIp = socket.inetAddress?.hostAddress ?: "127.0.0.1"
            val remoteIp = when {
                rawRemoteIp.startsWith("::ffff:") -> rawRemoteIp.removePrefix("::ffff:")
                rawRemoteIp == "0:0:0:0:0:0:0:1" || rawRemoteIp == "::1" -> "127.0.0.1"
                else -> rawRemoteIp
            }
            val requestId = UUID.randomUUID().toString()
            totalRequests.incrementAndGet()

            val pendingResp = PendingHttpResponse(output)
            val handler = onRequestCallback
            if (handler == null) {
                pendingResp.sendFull(
                    503,
                    emptyMap(),
                    "{\\"error\\":{\\"message\\":\\"WorkBuddy JS runtime is not attached yet\\"}}"
                )
                return
            }

            pending[requestId] = pendingResp
            try {
                handler(
                    IncomingHttpRequest(
                        requestId = requestId,
                        method = method,
                        path = path,
                        query = query,
                        headers = headers,
                        body = body,
                        remoteIp = remoteIp
                    )
                )
            } catch (t: Throwable) {
                pending.remove(requestId)
                pendingResp.sendFull(
                    500,
                    emptyMap(),
                    "{\\"error\\":{\\"message\\":\\"Failed to dispatch request to JS bridge\\"}}"
                )
                return
            }

            val completed = pendingResp.latch.await(180, TimeUnit.SECONDS)
            if (!completed) {
                pending.remove(requestId)
                if (!pendingResp.isHeaderSent()) {
                    pendingResp.sendFull(
                        504,
                        emptyMap(),
                        "{\\"error\\":{\\"message\\":\\"Gateway request timed out\\",\\"type\\":\\"timeout_error\\"}}"
                    )
                } else {
                    pendingResp.endStream()
                }
            }
        } catch (_: SocketTimeoutException) {
            // idle client
        } catch (_: IOException) {
            // client closed
        } finally {
            activeConnections.decrementAndGet()
            try {
                socket.close()
            } catch (_: IOException) {
            }
        }
    }

    private fun readAsciiLine(input: BufferedInputStream, maxLen: Int): String? {
        val baos = ByteArrayOutputStream()
        var b = input.read()
        if (b == -1) return null
        while (b != -1) {
            if (b == '\\n'.code) break
            if (b != '\\r'.code) {
                if (baos.size() < maxLen) baos.write(b)
            }
            b = input.read()
        }
        return baos.toString(StandardCharsets.UTF_8.name())
    }

    private fun readRequestBody(input: BufferedInputStream, headers: Map<String, String>): String {
        val maxBodyBytes = 16 * 1024 * 1024
        val te = headers["transfer-encoding"]?.lowercase() ?: ""
        if (te.contains("chunked")) {
            val out = ByteArrayOutputStream()
            while (true) {
                val sizeLine = readAsciiLine(input, 1024) ?: break
                val semi = sizeLine.indexOf(';')
                val hex = (if (semi >= 0) sizeLine.substring(0, semi) else sizeLine).trim()
                val chunkSize = hex.toIntOrNull(16) ?: break
                if (chunkSize <= 0) {
                    readAsciiLine(input, 1024)
                    break
                }
                var remaining = chunkSize
                val buf = ByteArray(minOf(8192, chunkSize))
                while (remaining > 0) {
                    val read = input.read(buf, 0, minOf(buf.size, remaining))
                    if (read <= 0) break
                    if (out.size() + read <= maxBodyBytes) {
                        out.write(buf, 0, read)
                    }
                    remaining -= read
                }
                readAsciiLine(input, 64)
            }
            return out.toString(StandardCharsets.UTF_8.name())
        }

        val contentLength = headers["content-length"]?.toIntOrNull() ?: 0
        if (contentLength <= 0) return ""
        val toRead = minOf(contentLength, maxBodyBytes)
        val out = ByteArrayOutputStream(toRead)
        val buf = ByteArray(8192)
        var remaining = toRead
        while (remaining > 0) {
            val read = input.read(buf, 0, minOf(buf.size, remaining))
            if (read <= 0) break
            out.write(buf, 0, read)
            remaining -= read
        }
        return out.toString(StandardCharsets.UTF_8.name())
    }
}
`;
}

function buildServiceKt(packageName) {
  return `package ${packageName}.gateway

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.SystemClock

class LocalGatewayService : Service() {
    companion object {
        const val CHANNEL_ID = "workbuddy_local_gateway"
        const val NOTIFICATION_ID = 7864
        const val RESTORE_REQUEST_CODE = 7866
        const val ACTION_START = "com.ithtelab.workbuddymanager.gateway.START"
        const val ACTION_STOP = "com.ithtelab.workbuddymanager.gateway.STOP"
        const val ACTION_RESTORE = "com.ithtelab.workbuddymanager.gateway.RESTORE"
        const val EXTRA_PORT = "port"
        const val EXTRA_HOST = "host"
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(STOP_FOREGROUND_REMOVE)
                } else {
                    @Suppress("DEPRECATION")
                    stopForeground(true)
                }
            } catch (_: Throwable) {
            }
            stopSelf()
            return START_NOT_STICKY
        }

        val action = intent?.action
        if (action != ACTION_START && !LocalGatewayPrefs.getGatewayEnabled(this)) {
            stopSelf()
            return START_NOT_STICKY
        }

        val savedPort = LocalGatewayPrefs.getGatewayPort(this)
        val savedHost = LocalGatewayPrefs.getGatewayHost(this)
        val port = intent?.getIntExtra(EXTRA_PORT, savedPort) ?: savedPort
        val host = intent?.getStringExtra(EXTRA_HOST).orEmpty().ifBlank { savedHost }

        if (action == ACTION_START) {
            LocalGatewayPrefs.setGatewayPort(this, port)
            LocalGatewayPrefs.setGatewayHost(this, host)
        }

        try {
            ensureChannel()
            val notif = buildNotification(host, port)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            } else {
                startForeground(NOTIFICATION_ID, notif)
            }
        } catch (_: Throwable) {
            // Do not crash if system restricts foreground notification
        }

        LocalGatewayModule.ensureServerStarted(port)
        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        if (!LocalGatewayPrefs.getGatewayEnabled(this)) return
        try {
            val restoreIntent = Intent(applicationContext, LocalGatewayService::class.java).apply {
                action = ACTION_RESTORE
                putExtra(EXTRA_PORT, LocalGatewayPrefs.getGatewayPort(applicationContext))
                putExtra(EXTRA_HOST, LocalGatewayPrefs.getGatewayHost(applicationContext))
            }
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_ONE_SHOT
            }
            val pi = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                PendingIntent.getForegroundService(
                    applicationContext,
                    RESTORE_REQUEST_CODE,
                    restoreIntent,
                    flags
                )
            } else {
                PendingIntent.getService(
                    applicationContext,
                    RESTORE_REQUEST_CODE,
                    restoreIntent,
                    flags
                )
            }
            val am = getSystemService(Context.ALARM_SERVICE) as? AlarmManager
            // Use non-wakeup ELAPSED_REALTIME to save battery
            am?.set(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + 3_000L, pi)
        } catch (_: Throwable) {
            // Ignore ROM restrictions gracefully
        }
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val existing = nm.getNotificationChannel(CHANNEL_ID)
            if (existing == null) {
                val ch = NotificationChannel(
                    CHANNEL_ID,
                    "WorkBuddy 精简版后台服务",
                    NotificationManager.IMPORTANCE_LOW
                )
                ch.description = "保持本地网关与每日自动签到在后台低功耗运行"
                ch.setSound(null, null)
                ch.enableVibration(false)
                ch.setShowBadge(false)
                nm.createNotificationChannel(ch)
            }
        }
    }

    private fun buildNotification(host: String, port: Int): Notification {
        val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
        val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val pi = if (launchIntent != null) {
            PendingIntent.getActivity(this, 0, launchIntent, pendingFlags)
        } else {
            null
        }

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }

        val iconRes = if (applicationInfo.icon != 0) applicationInfo.icon else android.R.drawable.stat_sys_upload_done
        builder
            .setContentTitle("WorkBuddy 精简版后台运行中")
            .setContentText("本地网关 :$port · 低功耗保活已开启")
            .setSmallIcon(iconRes)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
        if (pi != null) {
            builder.setContentIntent(pi)
        }
        return builder.build()
    }
}
`;
}

function buildBootReceiverKt(packageName) {
  return `package ${packageName}.gateway

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class GatewayBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (
            action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_MY_PACKAGE_REPLACED &&
            action != "android.intent.action.QUICKBOOT_POWERON"
        ) {
            return
        }

        try {
            DailyCheckinReceiver.schedule(
                context,
                LocalGatewayPrefs.getDailyCheckinEnabled(context),
                LocalGatewayPrefs.getDailyCheckinHour(context)
            )
        } catch (_: Throwable) {
        }

        if (!LocalGatewayPrefs.getGatewayEnabled(context)) return

        try {
            val svcIntent = Intent(context, LocalGatewayService::class.java).apply {
                this.action = LocalGatewayService.ACTION_RESTORE
                putExtra(LocalGatewayService.EXTRA_PORT, LocalGatewayPrefs.getGatewayPort(context))
                putExtra(LocalGatewayService.EXTRA_HOST, LocalGatewayPrefs.getGatewayHost(context))
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(svcIntent)
            } else {
                context.startService(svcIntent)
            }
        } catch (_: Throwable) {
            // Android 14/15 may block FGS start on boot in some states; avoid crashing
        }
    }
}
`;
}

function buildDailyCheckinReceiverKt(packageName) {
  return `package ${packageName}.gateway

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import java.util.Calendar

class DailyCheckinReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_DAILY_CHECKIN = "com.ithtelab.workbuddymanager.gateway.DAILY_CHECKIN"
        const val REQUEST_CODE = 7865

        fun schedule(context: Context, enabled: Boolean, hour: Int) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val intent = Intent(context, DailyCheckinReceiver::class.java).apply {
                action = ACTION_DAILY_CHECKIN
            }
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }
            val pi = PendingIntent.getBroadcast(context, REQUEST_CODE, intent, flags)

            if (!enabled) {
                am.cancel(pi)
                return
            }

            val cal = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, hour.coerceIn(0, 23))
                set(Calendar.MINUTE, 5)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
                if (timeInMillis <= System.currentTimeMillis()) {
                    add(Calendar.DAY_OF_YEAR, 1)
                }
            }

            // Use non-wakeup RTC inexact repeating alarm so Android batches it with minimal battery drain
            am.setInexactRepeating(
                AlarmManager.RTC,
                cal.timeInMillis,
                AlarmManager.INTERVAL_DAY,
                pi
            )
        }
    }

    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != ACTION_DAILY_CHECKIN) return
        LocalGatewayModule.emitDailyCheckinTick()
    }
}
`;
}

function buildModuleKt(packageName) {
  return `package ${packageName}.gateway

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class LocalGatewayModule(private val reactCtx: ReactApplicationContext) : ReactContextBaseJavaModule(reactCtx) {

    companion object {
        private val sharedServer = LocalGatewayHttpServer()
        @Volatile
        private var activeContext: ReactApplicationContext? = null

        fun ensureServerStarted(port: Int) {
            try {
                if (!sharedServer.isRunning() || sharedServer.getPort() != port) {
                    sharedServer.start(port)
                }
            } catch (_: Throwable) {
                // Keep service alive even if port is temporarily busy
            }
        }

        fun emitDailyCheckinTick() {
            val ctx = activeContext ?: return
            if (!ctx.hasActiveReactInstance()) return
            try {
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("LocalDailyCheckinTick", Arguments.createMap())
            } catch (_: Throwable) {
            }
        }

        private fun emitRequestToJs(req: IncomingHttpRequest) {
            val ctx = activeContext ?: return
            if (!ctx.hasActiveReactInstance()) {
                sharedServer.sendResponse(
                    req.requestId,
                    503,
                    null,
                    "{\\"error\\":{\\"message\\":\\"WorkBuddy app JS runtime is starting\\"}}"
                )
                return
            }
            val map = Arguments.createMap()
            map.putString("requestId", req.requestId)
            map.putString("method", req.method)
            map.putString("path", req.path)
            map.putString("query", req.query)
            map.putString("body", req.body)
            map.putString("remoteIp", req.remoteIp)
            val hdr = Arguments.createMap()
            for ((k, v) in req.headers) {
                hdr.putString(k, v)
            }
            map.putMap("headers", hdr)

            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("LocalGatewayRequest", map)
        }
    }

    init {
        activeContext = reactCtx
        sharedServer.setRequestHandler { req -> emitRequestToJs(req) }
    }

    override fun getName(): String = "LocalGatewayModule"

    @ReactMethod
    fun startServer(port: Int, hostHint: String, promise: Promise) {
        try {
            activeContext = reactCtx
            sharedServer.setRequestHandler { req -> emitRequestToJs(req) }
            LocalGatewayPrefs.setGatewayEnabled(reactCtx, true)
            LocalGatewayPrefs.setGatewayPort(reactCtx, port)
            LocalGatewayPrefs.setGatewayHost(reactCtx, hostHint)
            sharedServer.start(port)
            startKeepAliveService(port, hostHint)
            promise.resolve(buildStatusMap())
        } catch (t: Throwable) {
            promise.reject("GATEWAY_START_ERROR", t.message ?: "启动本地网关失败", t)
        }
    }

    @ReactMethod
    fun stopServer(promise: Promise) {
        try {
            LocalGatewayPrefs.setGatewayEnabled(reactCtx, false)
            sharedServer.stop()
            stopKeepAliveService()
            promise.resolve(buildStatusMap())
        } catch (t: Throwable) {
            promise.reject("GATEWAY_STOP_ERROR", t.message ?: "停止本地网关失败", t)
        }
    }

    @ReactMethod
    fun getStatus(promise: Promise) {
        promise.resolve(buildStatusMap())
    }

    @ReactMethod
    fun getBatteryOptimizationStatus(promise: Promise) {
        try {
            val ignoring = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val pm = reactCtx.getSystemService(Context.POWER_SERVICE) as? PowerManager
                pm?.isIgnoringBatteryOptimizations(reactCtx.packageName) ?: false
            } else {
                true
            }
            val map = Arguments.createMap().apply {
                putBoolean("ignoringBatteryOptimizations", ignoring)
                putString("manufacturer", Build.MANUFACTURER ?: "")
                putInt("sdkInt", Build.VERSION.SDK_INT)
            }
            promise.resolve(map)
        } catch (t: Throwable) {
            promise.reject("BATTERY_STATUS_ERROR", t.message ?: "读取电池优化状态失败", t)
        }
    }

    @ReactMethod
    fun requestIgnoreBatteryOptimizations(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:" + reactCtx.packageName)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                try {
                    reactCtx.startActivity(intent)
                    promise.resolve(true)
                    return
                } catch (_: Throwable) {
                    val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    reactCtx.startActivity(fallback)
                    promise.resolve(true)
                    return
                }
            }
            promise.resolve(false)
        } catch (t: Throwable) {
            promise.reject("BATTERY_REQ_ERROR", t.message ?: "无法打开电池优化设置", t)
        }
    }

    @ReactMethod
    fun openAppSettings(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.fromParts("package", reactCtx.packageName, null)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactCtx.startActivity(intent)
            promise.resolve(true)
        } catch (t: Throwable) {
            promise.reject("OPEN_SETTINGS_ERROR", t.message ?: "无法打开应用设置", t)
        }
    }

    @ReactMethod
    fun savePersistentValue(key: String, value: String, promise: Promise) {
        try {
            promise.resolve(LocalGatewayPrefs.setValue(reactCtx, key, value))
        } catch (t: Throwable) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun getPersistentValue(key: String, promise: Promise) {
        try {
            promise.resolve(LocalGatewayPrefs.getValue(reactCtx, key))
        } catch (t: Throwable) {
            promise.resolve(null)
        }
    }

    @ReactMethod
    fun scheduleDailyCheckin(enabled: Boolean, hour: Int, promise: Promise) {
        try {
            LocalGatewayPrefs.setDailyCheckinEnabled(reactCtx, enabled)
            LocalGatewayPrefs.setDailyCheckinHour(reactCtx, hour)
            DailyCheckinReceiver.schedule(reactCtx, enabled, hour)
            promise.resolve(true)
        } catch (t: Throwable) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun sendResponse(requestId: String, statusCode: Int, headersJson: String?, body: String) {
        sharedServer.sendResponse(requestId, statusCode, headersJson, body)
    }

    @ReactMethod
    fun startStream(requestId: String, statusCode: Int, headersJson: String?) {
        sharedServer.startStream(requestId, statusCode, headersJson)
    }

    @ReactMethod
    fun writeStreamChunk(requestId: String, chunk: String) {
        sharedServer.writeStreamChunk(requestId, chunk)
    }

    @ReactMethod
    fun endStream(requestId: String) {
        sharedServer.endStream(requestId)
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for RN NativeEventEmitter
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for RN NativeEventEmitter
    }

    private fun buildStatusMap() = Arguments.createMap().apply {
        putBoolean("running", sharedServer.isRunning())
        putInt("port", sharedServer.getPort())
        putInt("activeConnections", sharedServer.getActiveConnections())
        putInt("totalRequests", sharedServer.getTotalRequests())
        putDouble("startedAt", sharedServer.getStartedAt().toDouble())
    }

    private fun startKeepAliveService(port: Int, hostHint: String) {
        try {
            val intent = Intent(reactCtx, LocalGatewayService::class.java).apply {
                action = LocalGatewayService.ACTION_START
                putExtra(LocalGatewayService.EXTRA_PORT, port)
                putExtra(LocalGatewayService.EXTRA_HOST, hostHint)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                reactCtx.startForegroundService(intent)
            } else {
                reactCtx.startService(intent)
            }
        } catch (_: Throwable) {
            // Foreground service is optional keep-alive; HTTP server itself is already listening
        }
    }

    private fun stopKeepAliveService() {
        try {
            val intent = Intent(reactCtx, LocalGatewayService::class.java).apply {
                action = LocalGatewayService.ACTION_STOP
            }
            reactCtx.startService(intent)
        } catch (_: Throwable) {
        }
    }
}
`;
}

function buildPackageKt(packageName) {
  return `package ${packageName}.gateway

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class LocalGatewayPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(LocalGatewayModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
`;
}

module.exports = function withLocalGateway(config) {
  const packageName = config.android?.package || 'com.ithtelab.workbuddymanager';

  config = withAndroidManifest(config, (cfg) => {
    cfg.modResults = ensurePermissionsAndService(cfg.modResults);
    return cfg;
  });

  config = withMainApplication(config, (cfg) => {
    cfg.modResults.contents = patchMainApplication(cfg.modResults.contents, packageName);
    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const projectRoot = cfg.modRequest.platformProjectRoot;
      const pkgPath = packageName.replace(/\./g, path.sep);
      const targetDir = path.join(projectRoot, 'app', 'src', 'main', 'java', pkgPath, 'gateway');
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, 'LocalGatewayPrefs.kt'), buildPrefsKt(packageName), 'utf8');
      fs.writeFileSync(path.join(targetDir, 'LocalGatewayHttpServer.kt'), buildHttpServerKt(packageName), 'utf8');
      fs.writeFileSync(path.join(targetDir, 'LocalGatewayService.kt'), buildServiceKt(packageName), 'utf8');
      fs.writeFileSync(path.join(targetDir, 'GatewayBootReceiver.kt'), buildBootReceiverKt(packageName), 'utf8');
      fs.writeFileSync(path.join(targetDir, 'DailyCheckinReceiver.kt'), buildDailyCheckinReceiverKt(packageName), 'utf8');
      fs.writeFileSync(path.join(targetDir, 'LocalGatewayModule.kt'), buildModuleKt(packageName), 'utf8');
      fs.writeFileSync(path.join(targetDir, 'LocalGatewayPackage.kt'), buildPackageKt(packageName), 'utf8');
      return cfg;
    },
  ]);

  return config;
};
