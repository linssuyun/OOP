import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';

export type QueueOrderStatus = 'Pending' | 'Preparing' | 'Ready' | 'Completed';
export const QUEUE_ORDER_STATUSES: readonly QueueOrderStatus[] = [
  'Pending',
  'Preparing',
  'Ready',
  'Completed',
];

export interface AdminCategory {
  id: number;
  name: string;
  icon: string;
  sortOrder: number;
}

export interface ManagedMenuItemProps {
  id: number;
  categoryId: number;
  category: string;
  name: string;
  price: number;
  description: string;
  image: string;
  isAvailable: boolean;
  sortOrder: number;
}

export interface MenuItemInput {
  categoryId: unknown;
  name: unknown;
  price: unknown;
  description: unknown;
  image: unknown;
  isAvailable?: unknown;
}

export interface PickupQueueOrderProps {
  pickupNumber: number;
  submittedAt: string;
  status: QueueOrderStatus;
  order: unknown;
}

export interface MenuItemRepository {
  listCategories(): AdminCategory[];
  listAllItems(): ManagedMenuItem[];
  getItemById(id: number): ManagedMenuItem;
  createItem(draft: MenuItemDraft): ManagedMenuItem;
  updateItem(id: number, draft: MenuItemDraft): ManagedMenuItem;
  setAvailability(id: number, isAvailable: boolean): ManagedMenuItem;
  deleteItem(id: number): void;
}

export interface OrderQueueRepository {
  listOrders(): PickupQueueOrder[];
  updateOrderStatus(pickupNumber: number, status: QueueOrderStatus): void;
}

/**
 * Validated input value object for creating or updating a menu item.
 */
export class MenuItemDraft {
  private readonly categoryId: number;
  private readonly name: string;
  private readonly price: number;
  private readonly description: string;
  private readonly image: string;
  private readonly isAvailable: boolean;

  constructor(raw: MenuItemInput) {
    const categoryId = Number(raw.categoryId);
    const name = String(raw.name ?? '').trim();
    const price = Number(raw.price);
    const description = String(raw.description ?? '').trim();
    const image = String(raw.image ?? '').trim();

    if (!Number.isInteger(categoryId) || categoryId < 1) {
      throw new Error('Invalid category');
    }
    if (!name) {
      throw new Error('Item name is required');
    }
    if (!Number.isInteger(price) || price < 0) {
      throw new Error('Price must be a non-negative integer');
    }
    if (!description) {
      throw new Error('Description is required');
    }
    if (!image) {
      throw new Error('Image path is required');
    }

    this.categoryId = categoryId;
    this.name = name;
    this.price = price;
    this.description = description;
    this.image = image;
    this.isAvailable = raw.isAvailable === undefined ? true : Boolean(raw.isAvailable);
  }

  getCategoryId(): number { return this.categoryId; }
  getName(): string { return this.name; }
  getPrice(): number { return this.price; }
  getDescription(): string { return this.description; }
  getImage(): string { return this.image; }
  getIsAvailable(): boolean { return this.isAvailable; }
}

/**
 * Domain entity representing a menu item managed in the staff dashboard.
 */
export class ManagedMenuItem {
  private readonly id: number;
  private readonly categoryId: number;
  private readonly category: string;
  private readonly name: string;
  private readonly price: number;
  private readonly description: string;
  private readonly image: string;
  private isAvailable: boolean;
  private readonly sortOrder: number;

  constructor(props: ManagedMenuItemProps) {
    this.id = props.id;
    this.categoryId = props.categoryId;
    this.category = props.category;
    this.name = props.name;
    this.price = props.price;
    this.description = props.description;
    this.image = props.image;
    this.isAvailable = props.isAvailable;
    this.sortOrder = props.sortOrder;
  }

  getId(): number { return this.id; }
  getCategoryId(): number { return this.categoryId; }
  getCategory(): string { return this.category; }
  getName(): string { return this.name; }
  getPrice(): number { return this.price; }
  getDescription(): string { return this.description; }
  getImage(): string { return this.image; }
  getIsAvailable(): boolean { return this.isAvailable; }
  getSortOrder(): number { return this.sortOrder; }

  setAvailable(available: boolean): void {
    this.isAvailable = available;
  }

  toJSON(): ManagedMenuItemProps {
    return {
      id: this.id,
      categoryId: this.categoryId,
      category: this.category,
      name: this.name,
      price: this.price,
      description: this.description,
      image: this.image,
      isAvailable: this.isAvailable,
      sortOrder: this.sortOrder,
    };
  }
}

/**
 * Domain entity representing an order in the pickup queue.
 */
export class PickupQueueOrder {
  private readonly pickupNumber: number;
  private readonly submittedAt: string;
  private status: QueueOrderStatus;
  private readonly order: unknown;

  constructor(props: PickupQueueOrderProps) {
    if (!PickupQueueOrder.isValidStatus(props.status)) {
      throw new Error('Invalid status');
    }
    this.pickupNumber = props.pickupNumber;
    this.submittedAt = props.submittedAt;
    this.status = props.status;
    this.order = props.order;
  }

  static isValidStatus(status: unknown): status is QueueOrderStatus {
    return typeof status === 'string' && (QUEUE_ORDER_STATUSES as readonly string[]).includes(status);
  }

  getPickupNumber(): number { return this.pickupNumber; }
  getSubmittedAt(): string { return this.submittedAt; }
  getStatus(): QueueOrderStatus { return this.status; }
  getOrder(): unknown { return this.order; }

  changeStatus(nextStatus: QueueOrderStatus): void {
    if (!PickupQueueOrder.isValidStatus(nextStatus)) {
      throw new Error('Invalid status');
    }
    this.status = nextStatus;
  }

  toJSON(): PickupQueueOrderProps {
    return {
      pickupNumber: this.pickupNumber,
      submittedAt: this.submittedAt,
      status: this.status,
      order: this.order,
    };
  }
}

/**
 * Application service for MenuItem CRUD and availability toggling.
 */
export class MenuCatalogManager {
  private readonly repository: MenuItemRepository;

  constructor(repository: MenuItemRepository) {
    this.repository = repository;
  }

  getOverview(images: string[] = []): {
    categories: AdminCategory[];
    items: ManagedMenuItem[];
    images: string[];
  } {
    return {
      categories: this.repository.listCategories(),
      items: this.repository.listAllItems(),
      images: [...images],
    };
  }

  createItem(raw: MenuItemInput): ManagedMenuItem {
    const draft = new MenuItemDraft(raw);
    this.assertCategoryExists(draft.getCategoryId());
    return this.repository.createItem(draft);
  }

  updateItem(id: number, raw: MenuItemInput): ManagedMenuItem {
    this.assertValidId(id);
    const draft = new MenuItemDraft(raw);
    this.assertCategoryExists(draft.getCategoryId());
    return this.repository.updateItem(id, draft);
  }

  toggleAvailability(id: number, isAvailable: boolean): ManagedMenuItem {
    this.assertValidId(id);
    return this.repository.setAvailability(id, Boolean(isAvailable));
  }

  deleteItem(id: number): void {
    this.assertValidId(id);
    this.repository.deleteItem(id);
  }

  private assertValidId(id: number): void {
    if (!Number.isInteger(id) || id < 1) {
      throw new Error('Invalid item id');
    }
  }

  private assertCategoryExists(categoryId: number): void {
    const exists = this.repository.listCategories().some(c => c.id === categoryId);
    if (!exists) {
      throw new Error('Category not found');
    }
  }
}

/**
 * Application service for managing the staff pickup queue.
 */
export class PickupQueueManager {
  private readonly repository: OrderQueueRepository;

  constructor(repository: OrderQueueRepository) {
    this.repository = repository;
  }

  getOrders(): PickupQueueOrder[] {
    return this.repository.listOrders();
  }

  updateStatus(pickupNumber: number, nextStatus: unknown): void {
    if (!Number.isInteger(pickupNumber) || pickupNumber < 1) {
      throw new Error('Invalid pickup number');
    }
    if (!PickupQueueOrder.isValidStatus(nextStatus)) {
      throw new Error('Invalid status');
    }
    this.repository.updateOrderStatus(pickupNumber, nextStatus);
  }
}

/**
 * Manages staff authentication, brute-force lockout, and session tokens.
 */
export class StaffSessionManager {
  private readonly username: string;
  private readonly password: string;
  private readonly sessionTtlMs: number;
  private readonly maxFailedAttempts: number;
  private readonly lockoutDurationMs: number;
  private readonly sessions = new Map<string, number>();
  private failedAttempts = 0;
  private blockedUntil = 0;

  constructor(
    username: string,
    password: string,
    options: {sessionTtlMs?: number; maxFailedAttempts?: number; lockoutDurationMs?: number} = {}
  ) {
    this.username = username;
    this.password = password;
    this.sessionTtlMs = options.sessionTtlMs ?? 8 * 3600 * 1000;
    this.maxFailedAttempts = options.maxFailedAttempts ?? 5;
    this.lockoutDurationMs = options.lockoutDurationMs ?? 60 * 1000;
  }

  isAuthorized(token: string, now = Date.now()): boolean {
    if (!token) return false;
    const expiresAt = this.sessions.get(token) ?? 0;
    if (expiresAt > now) {
      return true;
    }
    this.sessions.delete(token);
    return false;
  }

  login(username: string, password: string, existingToken = '', now = Date.now()): string {
    if (now < this.blockedUntil) {
      const err = new Error('Too many attempts. Try again in one minute.') as Error & {statusCode?: number};
      err.statusCode = 429;
      throw err;
    }

    if (!this.timingSafeEquals(username, this.username) || !this.timingSafeEquals(password, this.password)) {
      if (++this.failedAttempts >= this.maxFailedAttempts) {
        this.blockedUntil = now + this.lockoutDurationMs;
        this.failedAttempts = 0;
      }
      const err = new Error('Incorrect username or password') as Error & {statusCode?: number};
      err.statusCode = 401;
      throw err;
    }

    this.failedAttempts = 0;
    if (existingToken) {
      this.sessions.delete(existingToken);
    }
    const token = randomBytes(32).toString('hex');
    this.sessions.set(token, now + this.sessionTtlMs);
    return token;
  }

  logout(token: string): void {
    if (token) {
      this.sessions.delete(token);
    }
  }

  getSessionMaxAgeSeconds(): number {
    return Math.floor(this.sessionTtlMs / 1000);
  }

  private timingSafeEquals(a: string, b: string): boolean {
    const hash = (value: string) => createHash('sha256').update(value).digest();
    return timingSafeEqual(hash(a), hash(b));
  }
}
