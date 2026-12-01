package run.halo.app.content.comment;

import com.google.common.net.InetAddresses;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.http.HttpHeaders;
import org.springframework.http.server.reactive.ServerHttpRequestDecorator;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.util.UriUtils;
import reactor.netty.http.server.HttpServerRequest;
import run.halo.app.core.extension.User;
import run.halo.app.core.extension.content.Comment;
import run.halo.app.extension.AbstractExtension;
import run.halo.app.extension.MetadataOperator;
import run.halo.app.extension.MetadataUtil;
import run.halo.app.infra.properties.HaloProperties;

/** Public display metadata captured when a comment or reply is submitted. */
@Component
public class CommentDisplay {
    static final String SITE_OWNER = "content.halo.run/site-owner";
    static final String REGION = "content.halo.run/ip-region";
    static final String HEADER = "X-Halo-Comment-Region";
    static final String UNKNOWN = "未知地区";
    private static final Pattern PLACE = Pattern.compile("[\\p{L}][\\p{L}\\p{M} ·'’-]{0,63}");
    private final Set<InetAddress> proxies;

    public CommentDisplay(HaloProperties properties) {
        this.proxies = properties.getCommentRegionProxies().stream()
                .map(InetAddresses::forString)
                .collect(Collectors.toUnmodifiableSet());
    }

    public void captureRegion(ServerRequest request, AbstractExtension message) {
        // The transport peer remains authoritative even with Spring forwarded-header processing.
        var http = request.exchange().getRequest();
        InetAddress peer = null;
        try {
            Object nativeRequest = ServerHttpRequestDecorator.getNativeRequest(http);
            if (nativeRequest instanceof HttpServerRequest netty
                    && netty.connectionRemoteAddress() instanceof InetSocketAddress socket) {
                peer = socket.getAddress();
            }
        } catch (IllegalArgumentException ignored) {
            // A non-Netty adapter may not expose the original transport address.
        }
        MetadataUtil.nullSafeAnnotations(message).put(REGION, region(peer, http.getHeaders()));
    }

    String region(InetAddress peer, HttpHeaders headers) {
        if (peer == null) {
            return UNKNOWN;
        }
        if (proxies.contains(peer)) {
            List<String> values = headers.getOrEmpty(HEADER);
            if (values.size() == 1 && values.getFirst().length() <= 768) {
                try {
                    String place = UriUtils.decode(values.getFirst(), StandardCharsets.UTF_8)
                            .strip();
                    return PLACE.matcher(place).matches() ? place : UNKNOWN;
                } catch (IllegalArgumentException ignored) {
                    return UNKNOWN;
                }
            }
            return UNKNOWN;
        }
        if (headers.containsHeader("Forwarded")
                || headers.containsHeader("X-Forwarded-For")
                || headers.containsHeader("X-Real-IP")) {
            return UNKNOWN;
        }
        return peer.isLoopbackAddress()
                        || peer.isSiteLocalAddress()
                        || peer.isLinkLocalAddress()
                        || (peer.getAddress().length == 16 && (peer.getAddress()[0] & 0xfe) == 0xfc)
                ? "本地"
                : UNKNOWN;
    }

    public static boolean isSiteOwner(Comment.CommentOwner owner) {
        return owner != null
                && User.KIND.equals(owner.getKind())
                && Boolean.parseBoolean(owner.getAnnotation(SITE_OWNER));
    }

    public static String regionOf(MetadataOperator metadata) {
        if (metadata == null || metadata.getAnnotations() == null) {
            return UNKNOWN;
        }
        var place = metadata.getAnnotations().get(REGION);
        return place != null && PLACE.matcher(place).matches() ? place : UNKNOWN;
    }
}
