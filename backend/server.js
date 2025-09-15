const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const cors = require('cors');
require('dotenv').config();

const app = express();
const port = 3000;

app.use(express.json());
app.use(cors());

// MySQL Connection Pool
const pool = mysql.createPool({
    connectionLimit: 10,
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_DATABASE || 's_mart_db'
});

// Test DB connection
pool.getConnection()
    .then(connection => {
        console.log('Connected to MySQL database');
        connection.release();
    })
    .catch(err => {
        console.error('Error connecting to MySQL:', err);
    });

/* ================================
   AUTH: Signup & Login
   ================================ */
app.post('/api/signup', async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }

    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const [result] = await pool.query(
            'INSERT INTO users (email, password) VALUES (?, ?)',
            [email, hashedPassword]
        );
        res.status(201).json({ message: 'User registered successfully', userId: result.insertId });
    } catch (error) {
        console.error('❌ Error during signup:', error);
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ error: 'Email already exists' });
        }
        res.status(500).json({ error: 'Failed to register user' });
    }
});

app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }

    try {
        const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
        const user = rows[0];

        if (!user) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }

        const isMatch = await bcrypt.compare(password, user.password);

        if (isMatch) {
            res.status(200).json({ message: 'Login successful', userId: user.id });
        } else {
            res.status(401).json({ error: 'Invalid email or password' });
        }
    } catch (error) {
        console.error('❌ Error during login:', error);
        res.status(500).json({ error: 'Failed to login' });
    }
});

/* ================================
   CUSTOMER ROUTES (products.html)
   ================================ */

// Get all products
app.get('/api/products', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT * FROM products');
        res.json(rows);
    } catch (err) {
        console.error('Get products error:', err);
        res.status(500).json({ error: 'Failed to fetch products' });
    }
});

// Get trending products
app.get('/api/products/trending', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT * FROM products WHERE is_trending = TRUE');
        res.json(rows);
    } catch (err) {
        console.error('Get trending products error:', err);
        res.status(500).json({ error: 'Failed to fetch trending products' });
    }
});

// Get products by category
app.get('/api/products/category/:category', async (req, res) => {
    const { category } = req.params;
    try {
        const [rows] = await pool.query('SELECT * FROM products WHERE category = ?', [category]);
        res.json(rows);
    } catch (err) {
        console.error('Get products by category error:', err);
        res.status(500).json({ error: 'Failed to fetch products by category' });
    }
});

/* ================================
   ADMIN ROUTES (productsAdmin.html)
   ================================ */

// Add product
app.post('/api/admin/products', async (req, res) => {
    let { name, price, image, category, description, is_trending } = req.body;
    if (!name || !price || !image || !category) {
        return res.status(400).json({ error: 'Missing required fields' });
    }
    // Ensure is_trending is boolean (MySQL expects 0/1)
    is_trending = is_trending === true || is_trending === 'true' ? 1 : 0;

    try {
        const [result] = await pool.query(
            'INSERT INTO products (name, price, image, category, description, is_trending) VALUES (?, ?, ?, ?, ?, ?)',
            [name, price, image, category, description, is_trending]
        );
        res.status(201).json({ message: '✅ Product added successfully', id: result.insertId });
    } catch (error) {
        console.error('Error adding product:', error);
        res.status(500).json({ error: 'Failed to add product' });
    }
});

// Update product
app.put('/api/admin/products/:id', async (req, res) => {
    const { id } = req.params;
    let { name, price, image, category, description, is_trending } = req.body;
    if (!name || !price || !image || !category) {
        return res.status(400).json({ error: 'Missing required fields' });
    }
    is_trending = is_trending === true || is_trending === 'true' ? 1 : 0;

    try {
        await pool.query(
            'UPDATE products SET name=?, price=?, image=?, category=?, description=?, is_trending=? WHERE id=?',
            [name, price, image, category, description, is_trending, id]
        );
        res.json({ message: '✅ Product updated successfully' });
    } catch (error) {
        console.error('Error updating product:', error);
        res.status(500).json({ error: 'Failed to update product' });
    }
});

// Delete product
app.delete('/api/admin/products/:id', async (req, res) => {
    const { id } = req.params;
    try {
        await pool.query('DELETE FROM products WHERE id=?', [id]);
        res.json({ message: '✅ Product deleted successfully' });
    } catch (error) {
        console.error('Error deleting product:', error);
        res.status(500).json({ error: 'Failed to delete product' });
    }
});
// Get product by ID
app.get('/api/products/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query('SELECT * FROM products WHERE id = ?', [id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Product not found' });
    res.json(rows[0]);
  } catch (err) {
    console.error('Get product by ID error:', err);
    res.status(500).json({ error: 'Failed to fetch product' });
  }
});

// Get cart items for a user
app.get('/api/cart/:userId', async (req, res) => {
    const { userId } = req.params;
    try {
        const [rows] = await pool.query(`
            SELECT c.id, c.quantity, p.name, p.price, p.image 
            FROM cart_items c 
            JOIN products p ON c.product_id = p.id 
            WHERE c.user_id = ?`, [userId]);
        res.json(rows);
    } catch (err) {
        console.error('Get cart error:', err);
        res.status(500).json({ error: 'Failed to fetch cart items' });
    }
});

// Add item to cart
app.post('/api/cart', async (req, res) => {
    const { userId, productId, quantity } = req.body;
    try {
        // check if product already in cart
        const [existing] = await pool.query(
            'SELECT * FROM cart_items WHERE user_id=? AND product_id=?',
            [userId, productId]
        );
        if (existing.length > 0) {
            await pool.query(
                'UPDATE cart_items SET quantity = quantity + ? WHERE user_id=? AND product_id=?',
                [quantity, userId, productId]
            );
            return res.json({ message: 'Cart updated!' });
        }
        await pool.query(
            'INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)',
            [userId, productId, quantity]
        );
        res.json({ message: 'Product added to cart!' });
    } catch (err) {
        console.error('Add to cart error:', err);
        res.status(500).json({ error: 'Failed to add to cart' });
    }
});

// Update cart item quantity
app.put('/api/cart/:id', async (req, res) => {
    const { id } = req.params;
    const { quantity } = req.body;
    try {
        await pool.query('UPDATE cart_items SET quantity = ? WHERE id = ?', [quantity, id]);
        res.json({ message: 'Cart item updated!' });
    } catch (err) {
        console.error('Update cart error:', err);
        res.status(500).json({ error: 'Failed to update item' });
    }
});

// Remove item from cart
app.delete('/api/cart/:id', async (req, res) => {
    const { id } = req.params;
    try {
        await pool.query('DELETE FROM cart_items WHERE id = ?', [id]);
        res.json({ message: 'Item removed from cart!' });
    } catch (err) {
        console.error('Delete cart error:', err);
        res.status(500).json({ error: 'Failed to remove item' });
    }
});

// Checkout (clear user cart)
app.post('/api/checkout', async (req, res) => {
    const { userId } = req.body;
    try {
        await pool.query('DELETE FROM cart_items WHERE user_id = ?', [userId]);
        res.json({ message: 'Checkout successful! Your order has been placed.' });
    } catch (err) {
        console.error('Checkout error:', err);
        res.status(500).json({ error: 'Checkout failed' });
    }
});


/* ================================
   START SERVER
   ================================ */
app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
});