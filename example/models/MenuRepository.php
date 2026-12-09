<?php
declare(strict_types=1);

/**
 * Data access object for querying menu categories and dishes from SQL.
 */
class MenuRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /**
     * Returns all categories ordered for display, including available dish counts.
     *
     * @return array<int, array<string, int|string>>
     */
    public function getCategories(): array
    {
        $sql = <<<'SQL'
            SELECT
                c.id,
                c.name,
                c.icon,
                c.sort_order,
                COUNT(m.id) AS item_count
            FROM categories c
            LEFT JOIN menu_items m
                ON m.category_id = c.id
                AND m.is_available = 1
            GROUP BY c.id, c.name, c.icon, c.sort_order
            ORDER BY c.sort_order ASC, c.id ASC
        SQL;

        $rows = $this->pdo->query($sql)->fetchAll();

        return array_map(static fn(array $row): array => [
            'id' => (int) $row['id'],
            'name' => (string) $row['name'],
            'icon' => (string) $row['icon'],
            'sortOrder' => (int) $row['sort_order'],
            'itemCount' => (int) $row['item_count'],
        ], $rows);
    }

    /**
     * Returns available menu items, optionally filtered by category name in SQL.
     *
     * @return array<int, array<string, int|string>>
     */
    public function getMenuItems(?string $category = null): array
    {
        $baseSql = <<<'SQL'
            SELECT
                m.id,
                m.name,
                m.price,
                m.description,
                m.image,
                c.id AS category_id,
                c.name AS category_name
            FROM menu_items m
            INNER JOIN categories c ON c.id = m.category_id
            WHERE m.is_available = 1
        SQL;

        $params = [];
        if ($category !== null && $category !== '' && strtolower($category) !== 'all') {
            $baseSql .= ' AND c.name = :category';
            $params[':category'] = $category;
        }

        $baseSql .= ' ORDER BY c.sort_order ASC, m.sort_order ASC, m.id ASC';

        $stmt = $this->pdo->prepare($baseSql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        return array_map(static fn(array $row): array => [
            'id' => (int) $row['id'],
            'name' => (string) $row['name'],
            'price' => (int) $row['price'],
            'description' => (string) $row['description'],
            'image' => (string) $row['image'],
            'categoryId' => (int) $row['category_id'],
            'category' => (string) $row['category_name'],
        ], $rows);
    }
}
