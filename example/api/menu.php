<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    echo json_encode([
        'success' => false,
        'error' => 'Method Not Allowed',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

require_once dirname(__DIR__) . '/config/Database.php';
require_once dirname(__DIR__) . '/models/MenuRepository.php';

try {
    $database = new Database();
    $pdo = $database->getConnection();
    $repository = new MenuRepository($pdo);

    $categoryParam = isset($_GET['category']) ? trim((string) $_GET['category']) : null;
    $categories = $repository->getCategories();
    $items = $repository->getMenuItems($categoryParam);
    $totalCount = array_sum(array_column($categories, 'itemCount'));

    echo json_encode([
        'success' => true,
        'totalCount' => $totalCount,
        'categories' => $categories,
        'items' => $items,
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Failed to load menu data from database.',
    ], JSON_UNESCAPED_UNICODE);
}
