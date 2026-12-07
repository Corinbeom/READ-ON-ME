package bookapp.bookappback.push.service;

/** 푸시 서비스 한 곳에 메시지 하나를 보낸다. 반환값은 푸시 서비스의 HTTP 상태 코드. */
public interface PushGateway {
    boolean enabled();

    String publicKey();

    int send(String endpoint, String p256dh, String auth, byte[] payload) throws Exception;
}
