<?php
// Adminer negocia gzip con esta variable. El túnel termina HTTPS y HTTP/2.
unset($_SERVER['HTTP_ACCEPT_ENCODING']);

// Un cuerpo delimitado por el cierre del socket PHP puede dejar el navegador
// remoto esperando. En páginas normales enviamos el tamaño exacto en bytes.
// Para exportaciones grandes liberamos el buffer por bloques y conservamos
// el transporte de descarga original, sin anunciar una longitud parcial.
ob_start(static function (string $body, int $phase): string {
    if (($phase & PHP_OUTPUT_HANDLER_START) && ($phase & PHP_OUTPUT_HANDLER_FINAL) && !headers_sent()
        && !in_array(http_response_code(), [204, 304], true) && $_SERVER['REQUEST_METHOD'] !== 'HEAD') {
        header('Content-Length: ' . strlen($body));
    }
    return $body;
}, 2 * 1024 * 1024);
