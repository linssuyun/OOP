-- Karati Brunch Menu Database Schema & Seed Data (MySQL / MariaDB)
-- Optional: Import this file into phpMyAdmin / MySQL if you use MySQL instead of SQLite.

CREATE DATABASE IF NOT EXISTS karati_brunch
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE karati_brunch;

CREATE TABLE IF NOT EXISTS categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    icon VARCHAR(50) NOT NULL DEFAULT 'fa-cutlery',
    sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS menu_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    category_id INT NOT NULL,
    name VARCHAR(120) NOT NULL UNIQUE,
    price INT NOT NULL,
    description TEXT NOT NULL,
    image VARCHAR(255) NOT NULL,
    is_available TINYINT(1) NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_menu_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO categories (id, name, icon, sort_order) VALUES
    (1, 'Main Dishes', 'fa-birthday-cake', 1),
    (2, 'Side Dishes', 'fa-glass', 2),
    (3, 'Drinks', 'fa-snowflake-o', 3);

INSERT IGNORE INTO menu_items (id, category_id, name, price, description, image, is_available, sort_order) VALUES
    (1, 1, 'Bacon & Egg Toast', 60, 'Crispy toasted bread filled with savory bacon, fluffy egg, and fresh lettuce.', 'images/main1.png', 1, 1),
    (2, 1, 'Cheese Egg Pancake', 50, 'A golden Taiwanese egg pancake filled with melted cheese, rolled and sliced into bite-sized pieces.', 'images/main2.png', 1, 2),
    (3, 1, 'Ham & Egg Sandwich', 55, 'Lightly toasted bread layered with savory ham and fluffy egg for a classic breakfast favorite.', 'images/main3.png', 1, 3),
    (4, 1, 'Tuna Egg Pancake', 60, 'A golden Taiwanese egg pancake filled with savory tuna, rolled and sliced into bite-sized pieces.', 'images/main4.png', 1, 4),
    (5, 1, 'Sausage & Egg Burger', 65, 'A hearty burger featuring a juicy sausage patty and a fluffy egg, served on a toasted bun with fresh vegetables.', 'images/main5.png', 1, 5),
    (6, 1, 'Pan-Fried Radish Cake', 50, 'Crispy on the outside, tender on the inside, this radish cake is a delightful twist on a classic comfort food.', 'images/main6.png', 1, 6),
    (7, 2, 'French Fries', 45, 'Golden, crispy French fries lightly seasoned for a savory and satisfying snack.', 'images/side1.png', 1, 1),
    (8, 2, 'Chicken Nuggets', 45, 'Crispy golden chicken nuggets with a tender and juicy center.', 'images/side2.png', 1, 2),
    (9, 2, 'Hash Brown', 35, 'A golden potato patty with a crispy exterior and a soft, fluffy center.', 'images/side3.png', 1, 3),
    (10, 3, 'Iced Milk Tea', 35, 'A refreshing blend of milk and tea, served over ice with a hint of sweetness.', 'images/drink1.png', 1, 1),
    (11, 3, 'Iced Black Tea', 30, 'A refreshing blend of black tea, served over ice with a hint of sweetness.', 'images/drink2.png', 1, 2),
    (12, 3, 'Iced Coffee', 35, 'Rich and aromatic black coffee served over ice for a refreshing morning boost.', 'images/drink3.png', 1, 3);
