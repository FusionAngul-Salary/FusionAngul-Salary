<?php
$uri = parse_url($_SERVER["REQUEST_URI"], PHP_URL_PATH);
$docRoot = __DIR__;
$file = $docRoot . $uri;
$method = $_SERVER["REQUEST_METHOD"];
$time = date("H:i:s");
error_log("[$time] $method $uri");
if ($uri !== "/" && file_exists($file) && !is_dir($file)) {
    $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
    if ($ext === "php") {
        return false;
    }
    $mimes = [
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "application/javascript; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "png" => "image/png",
        "jpg" => "image/jpeg",
        "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "pdf" => "application/pdf",
        "webp" => "image/webp",
    ];
    if (isset($mimes[$ext])) {
        header("Content-Type: " . $mimes[$ext]);
    }
    if (
        in_array($ext, [
            "css",
            "js",
            "png",
            "jpg",
            "jpeg",
            "gif",
            "svg",
            "ico",
            "woff",
            "woff2",
        ])
    ) {
        header("Cache-Control: public, max-age=86400");
    } else {
        header("Cache-Control: no-cache, no-store, must-revalidate");
    }
    return false;
}
if (str_starts_with($uri, "/api/")) {
    $script = $docRoot . $uri;
    $script = strtok($script, "?");
    if (file_exists($script) && str_ends_with($script, ".php")) {
        return false;
    }
    http_response_code(404);
    header("Content-Type: application/json");
    echo json_encode([
        "success" => false,
        "message" => "API endpoint not found: $uri",
    ]);
    exit();
}
$candidates = [
    $docRoot . $uri . "/index.html",
    $docRoot . $uri . ".html",
    $docRoot . "/index.html",
];
foreach ($candidates as $candidate) {
    if (file_exists($candidate)) {
        header("Content-Type: text/html; charset=utf-8");
        readfile($candidate);
        exit();
    }
}
$rootIndex = $docRoot . "/index.html";
if (file_exists($rootIndex)) {
    header("Content-Type: text/html; charset=utf-8");
    readfile($rootIndex);
    exit();
}
http_response_code(404);
header("Content-Type: text/html");
echo '<h2 style="font-family:sans-serif;padding:40px">404 — Not Found: ' .
    htmlspecialchars($uri) .
    "</h2>";
exit();
