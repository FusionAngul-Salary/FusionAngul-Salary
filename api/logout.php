<?php
require_once __DIR__ . "/db.php";
require_once __DIR__ . "/helpers.php";
require_once __DIR__ . "/auth_check.php";
setCorsHeaders();
requirePost();
$token = getBearerToken();
if ($token) {
    $db = getDB();
    logoutSession($db, $token);
}
jsonOk(["message" => "Logged out successfully."]);
