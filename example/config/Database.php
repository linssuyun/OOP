<?php
declare(strict_types=1);

/**
 * Encapsulates PDO database connections for SQLite (default) and MySQL.
 */
class Database
{
    private ?PDO $pdo = null;
    private string $driver;
    private string $sqlitePath;
    private string $schemaPath;

    public function __construct(?string $driver = null)
    {
        $this->driver = $driver ?? (getenv('DB_DRIVER') ?: 'sqlite');
        $rootDir = dirname(__DIR__);
        $this->sqlitePath = $rootDir . '/database/karati_brunch.db';
        $this->schemaPath = $rootDir . '/database/menu.sql';
    }

    /**
     * Returns an initialized PDO connection.
     */
    public function getConnection(): PDO
    {
        if ($this->pdo !== null) {
            return $this->pdo;
        }

        $options = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ];

        if ($this->driver === 'mysql') {
            $host = getenv('DB_HOST') ?: '127.0.0.1';
            $port = getenv('DB_PORT') ?: '3306';
            $dbname = getenv('DB_NAME') ?: 'karati_brunch';
            $user = getenv('DB_USER') ?: 'root';
            $pass = getenv('DB_PASS') ?: '';

            $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $host, $port, $dbname);
            $this->pdo = new PDO($dsn, $user, $pass, $options);
            return $this->pdo;
        }

        $dbDir = dirname($this->sqlitePath);
        if (!is_dir($dbDir)) {
            mkdir($dbDir, 0755, true);
        }

        $this->pdo = new PDO('sqlite:' . $this->sqlitePath, null, null, $options);
        $this->pdo->exec('PRAGMA foreign_keys = ON;');
        $this->ensureSqliteSeeded($this->pdo);

        return $this->pdo;
    }

    /**
     * Initializes the SQLite schema and default menu data on first run.
     */
    private function ensureSqliteSeeded(PDO $pdo): void
    {
        $stmt = $pdo->query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'menu_items'");
        if ($stmt !== false && $stmt->fetch() !== false) {
            return;
        }

        if (!is_file($this->schemaPath)) {
            throw new RuntimeException('SQL schema file not found: ' . $this->schemaPath);
        }

        $sql = file_get_contents($this->schemaPath);
        if ($sql === false) {
            throw new RuntimeException('Failed to read SQL schema file: ' . $this->schemaPath);
        }

        $pdo->exec($sql);
    }
}
