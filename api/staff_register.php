<?php
require_once __DIR__ . "/db.php";
require_once __DIR__ . "/helpers.php";
setCorsHeaders();
requirePost();
const ALLOWED_DESIGNATIONS = [
    "Head Chef",
    "Sous Chef",
    "Line Cook",
    "Waiter",
    "Cashier",
    "Manager",
    "Housekeeping",
    "Security",
    "Helper",
];
const ALLOWED_DEPARTMENTS = [
    "Kitchen",
    "Service",
    "Management",
    "Housekeeping",
    "Security",
];
$body = getJsonBody();
$firstName = clean($body["first_name"] ?? "");
$lastName = clean($body["last_name"] ?? "");
$email = trim(strtolower($body["email"] ?? ""));
$phone = trim($body["phone"] ?? "");
$designation = clean($body["designation"] ?? "");
$department = clean($body["department"] ?? "");
$password = $body["password"] ?? "";
$errors = [];
if (strlen($firstName) < 2) {
    $errors["first_name"] = "First name must be at least 2 characters.";
}
if (strlen($lastName) < 1) {
    $errors["last_name"] = "Last name is required.";
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $errors["email"] = "Enter a valid email address.";
}
if (!preg_match('/^\d{10}$/', $phone)) {
    $errors["phone"] = "Enter a valid 10-digit phone number.";
}
if (!in_array($designation, ALLOWED_DESIGNATIONS, true)) {
    $errors["designation"] = "Select a valid designation.";
}
if (!in_array($department, ALLOWED_DEPARTMENTS, true)) {
    $errors["department"] = "Select a valid department.";
}
if (
    strlen($password) < 8 ||
    !preg_match("/[0-9]/", $password) ||
    !preg_match("/[^A-Za-z0-9]/", $password)
) {
    $errors["password"] =
        "Password must be at least 8 characters with a number and special character.";
}
if (!empty($errors)) {
    jsonErr("Validation failed.", 400, ["fields" => $errors]);
}
$db = getDB();
$dup = $db->prepare("SELECT id FROM staff WHERE email = ? LIMIT 1");
$dup->execute([$email]);
if ($dup->fetch()) {
    jsonErr("An account with this email already exists.", 400);
}
$hash = password_hash($password, PASSWORD_BCRYPT, ["cost" => 12]);
$year = date("Y");
$countRow = $db->prepare("SELECT COUNT(*) FROM staff WHERE employee_id LIKE ?");
$countRow->execute(["FA-{$year}-%"]);
$seq = (int) $countRow->fetchColumn() + 1;
$employeeId = sprintf("FA-%s-%03d", $year, $seq);
$stmt = $db->prepare('INSERT INTO staff
        (employee_id, name, email, password, phone, designation, department,
         join_date, basic_salary, is_active)
     VALUES
        (?, ?, ?, ?, ?, ?, ?,
         CURDATE(), 0.00, 0)');
$fullName = $firstName . " " . $lastName;
try {
    $stmt->execute([
        $employeeId,
        $fullName,
        $email,
        $hash,
        $phone,
        $designation,
        $department,
    ]);
} catch (PDOException $e) {
    if ($e->getCode() === "23000") {
        jsonErr("An account with this email already exists.", 400);
    }
    jsonErr("Registration failed. Please try again.", 500);
}
$newId = (int) $db->lastInsertId();
$ip =
    $_SERVER["HTTP_X_FORWARDED_FOR"] ?? ($_SERVER["REMOTE_ADDR"] ?? "unknown");
auditLog(
    $db,
    null,
    "STAFF_REGISTER",
    "staff",
    $newId,
    "New registration: $fullName ($email) | IP: $ip",
);
jsonOk(
    [
        "message" => "Account created successfully. Awaiting admin approval.",
        "employee_id" => $employeeId,
    ],
    201,
);
