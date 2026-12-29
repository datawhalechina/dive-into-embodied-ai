"""Pure Python 3 standard-library linear algebra and SO(3) helpers.

All matrices are represented as ``list[list[float]]`` (row-major) and vectors
as ``list[float]``. No third-party packages (e.g. NumPy/SciPy) are used.
"""

from __future__ import annotations

import math
from typing import Sequence

Vec = list[float]
Mat = list[list[float]]


def zeros_vec(n: int) -> Vec:
    return [0.0] * n


def zeros_mat(rows: int, cols: int) -> Mat:
    return [[0.0] * cols for _ in range(rows)]


def eye(n: int) -> Mat:
    m = zeros_mat(n, n)
    for i in range(n):
        m[i][i] = 1.0
    return m


def diag(values: Sequence[float]) -> Mat:
    n = len(values)
    m = zeros_mat(n, n)
    for i, v in enumerate(values):
        m[i][i] = float(v)
    return m


def clone_mat(a: Sequence[Sequence[float]]) -> Mat:
    return [[float(x) for x in row] for row in a]


def transpose(a: Sequence[Sequence[float]]) -> Mat:
    if not a:
        return []
    rows = len(a)
    cols = len(a[0])
    return [[float(a[r][c]) for r in range(rows)] for c in range(cols)]


def mat_add(a: Sequence[Sequence[float]], b: Sequence[Sequence[float]]) -> Mat:
    rows, cols = len(a), len(a[0])
    if len(b) != rows or len(b[0]) != cols:
        raise ValueError("Matrix shape mismatch in mat_add")
    return [[float(a[r][c]) + float(b[r][c]) for c in range(cols)] for r in range(rows)]


def mat_sub(a: Sequence[Sequence[float]], b: Sequence[Sequence[float]]) -> Mat:
    rows, cols = len(a), len(a[0])
    if len(b) != rows or len(b[0]) != cols:
        raise ValueError("Matrix shape mismatch in mat_sub")
    return [[float(a[r][c]) - float(b[r][c]) for c in range(cols)] for r in range(rows)]


def mat_scale(a: Sequence[Sequence[float]], s: float) -> Mat:
    return [[float(x) * s for x in row] for row in a]


def mat_mul(a: Sequence[Sequence[float]], b: Sequence[Sequence[float]]) -> Mat:
    rows_a = len(a)
    cols_a = len(a[0])
    rows_b = len(b)
    cols_b = len(b[0])
    if cols_a != rows_b:
        raise ValueError(f"Matrix shape mismatch in mat_mul: ({rows_a}, {cols_a}) x ({rows_b}, {cols_b})")
    out = zeros_mat(rows_a, cols_b)
    for i in range(rows_a):
        ai = a[i]
        oi = out[i]
        for k in range(cols_a):
            aik = float(ai[k])
            if aik == 0.0:
                continue
            bk = b[k]
            for j in range(cols_b):
                oi[j] += aik * float(bk[j])
    return out


def mat_vec(a: Sequence[Sequence[float]], v: Sequence[float]) -> Vec:
    cols = len(a[0])
    if len(v) != cols:
        raise ValueError(f"Shape mismatch in mat_vec: ({len(a)}, {cols}) x ({len(v)},)")
    return [sum(float(row[j]) * float(v[j]) for j in range(cols)) for row in a]


def vec_add(a: Sequence[float], b: Sequence[float]) -> Vec:
    if len(a) != len(b):
        raise ValueError("Vector length mismatch in vec_add")
    return [float(x) + float(y) for x, y in zip(a, b)]


def vec_sub(a: Sequence[float], b: Sequence[float]) -> Vec:
    if len(a) != len(b):
        raise ValueError("Vector length mismatch in vec_sub")
    return [float(x) - float(y) for x, y in zip(a, b)]


def vec_scale(a: Sequence[float], s: float) -> Vec:
    return [float(x) * s for x in a]


def dot(a: Sequence[float], b: Sequence[float]) -> float:
    if len(a) != len(b):
        raise ValueError("Vector length mismatch in dot")
    return sum(float(x) * float(y) for x, y in zip(a, b))


def norm2(v: Sequence[float]) -> float:
    return math.sqrt(sum(float(x) * float(x) for x in v))


def frob_norm(a: Sequence[Sequence[float]]) -> float:
    return math.sqrt(sum(float(x) * float(x) for row in a for x in row))


def cross(a: Sequence[float], b: Sequence[float]) -> Vec:
    if len(a) != 3 or len(b) != 3:
        raise ValueError("cross expects 3D vectors")
    return [
        float(a[1]) * float(b[2]) - float(a[2]) * float(b[1]),
        float(a[2]) * float(b[0]) - float(a[0]) * float(b[2]),
        float(a[0]) * float(b[1]) - float(a[1]) * float(b[0]),
    ]


def skew(v: Sequence[float]) -> Mat:
    """Return the 3x3 skew-symmetric cross-product matrix [v]_x."""
    if len(v) != 3:
        raise ValueError("skew expects a 3D vector")
    vx, vy, vz = float(v[0]), float(v[1]), float(v[2])
    return [
        [0.0, -vz, vy],
        [vz, 0.0, -vx],
        [-vy, vx, 0.0],
    ]


def unskew(s: Sequence[Sequence[float]]) -> Vec:
    """Extract a 3D vector from the skew-symmetric part of a 3x3 matrix."""
    if len(s) != 3 or len(s[0]) != 3:
        raise ValueError("unskew expects a 3x3 matrix")
    return [
        0.5 * (float(s[2][1]) - float(s[1][2])),
        0.5 * (float(s[0][2]) - float(s[2][0])),
        0.5 * (float(s[1][0]) - float(s[0][1])),
    ]


def solve(a: Sequence[Sequence[float]], b: Sequence[float]) -> Vec:
    """Solve Ax = b via Gaussian elimination with partial pivoting."""
    n = len(a)
    if n == 0 or len(a[0]) != n or len(b) != n:
        raise ValueError("solve expects an n x n matrix and length-n vector")
    aug = [list(map(float, a[i])) + [float(b[i])] for i in range(n)]
    for col in range(n):
        pivot_row = max(range(col, n), key=lambda r: abs(aug[r][col]))
        pivot_val = aug[pivot_row][col]
        if abs(pivot_val) < 1e-15:
            raise ValueError(f"Matrix is singular or nearly singular at column {col}")
        if pivot_row != col:
            aug[col], aug[pivot_row] = aug[pivot_row], aug[col]
        inv_p = 1.0 / aug[col][col]
        for j in range(col, n + 1):
            aug[col][j] *= inv_p
        for r in range(n):
            if r == col:
                continue
            factor = aug[r][col]
            if factor == 0.0:
                continue
            row_r = aug[r]
            row_c = aug[col]
            for j in range(col, n + 1):
                row_r[j] -= factor * row_c[j]
    return [aug[i][n] for i in range(n)]


def inv(a: Sequence[Sequence[float]]) -> Mat:
    """Invert a square matrix via Gauss-Jordan elimination with partial pivoting."""
    n = len(a)
    if n == 0 or len(a[0]) != n:
        raise ValueError("inv expects a square matrix")
    aug = [list(map(float, a[i])) + [1.0 if i == j else 0.0 for j in range(n)] for i in range(n)]
    for col in range(n):
        pivot_row = max(range(col, n), key=lambda r: abs(aug[r][col]))
        pivot_val = aug[pivot_row][col]
        if abs(pivot_val) < 1e-15:
            raise ValueError(f"Matrix is singular or nearly singular at column {col}")
        if pivot_row != col:
            aug[col], aug[pivot_row] = aug[pivot_row], aug[col]
        inv_p = 1.0 / aug[col][col]
        row_c = aug[col]
        for j in range(col, 2 * n):
            row_c[j] *= inv_p
        for r in range(n):
            if r == col:
                continue
            factor = aug[r][col]
            if factor == 0.0:
                continue
            row_r = aug[r]
            for j in range(col, 2 * n):
                row_r[j] -= factor * row_c[j]
    return [row[n:] for row in aug]


def so3_exp(omega: Sequence[float]) -> Mat:
    """Exponential map exp([omega]_x) in SO(3) via Rodrigues' formula."""
    if len(omega) != 3:
        raise ValueError("so3_exp expects a 3D rotation vector")
    theta = norm2(omega)
    k = skew(omega)
    k2 = mat_mul(k, k)
    if theta < 1e-8:
        # Taylor expansion avoids 0/0 cancellation near identity.
        t2 = theta * theta
        a = 1.0 - t2 / 6.0 + (t2 * t2) / 120.0
        b = 0.5 - t2 / 24.0 + (t2 * t2) / 720.0
    else:
        a = math.sin(theta) / theta
        b = (1.0 - math.cos(theta)) / (theta * theta)
    ident = eye(3)
    return mat_add(ident, mat_add(mat_scale(k, a), mat_scale(k2, b)))


def so3_log(r: Sequence[Sequence[float]]) -> Vec:
    """Logarithm map log(R)^vee in R^3 for R in SO(3).

    Handles small angles near 0 and rotations near pi without losing sign.
    """
    if len(r) != 3 or len(r[0]) != 3:
        raise ValueError("so3_log expects a 3x3 matrix")
    trace = float(r[0][0]) + float(r[1][1]) + float(r[2][2])
    cos_theta = max(-1.0, min(1.0, 0.5 * (trace - 1.0)))
    theta = math.acos(cos_theta)

    if theta < 1e-7:
        return unskew(r)

    if math.pi - theta < 1e-4:
        # Near pi, sin(theta) vanishes; extract the unit rotation axis from (R + I) / 2.
        diag_vals = [
            0.5 * (float(r[0][0]) + 1.0),
            0.5 * (float(r[1][1]) + 1.0),
            0.5 * (float(r[2][2]) + 1.0),
        ]
        idx = max(range(3), key=lambda i: diag_vals[i])
        axis = [0.0, 0.0, 0.0]
        axis[idx] = math.sqrt(max(0.0, diag_vals[idx]))
        if axis[idx] > 1e-12:
            for j in range(3):
                if j != idx:
                    axis[j] = 0.25 * (float(r[idx][j]) + float(r[j][idx])) / axis[idx]
            # Normalize for numerical safety.
            n = norm2(axis)
            if n > 0.0:
                axis = vec_scale(axis, 1.0 / n)
        return vec_scale(axis, theta)

    scale = theta / (2.0 * math.sin(theta))
    return [
        scale * (float(r[2][1]) - float(r[1][2])),
        scale * (float(r[0][2]) - float(r[2][0])),
        scale * (float(r[1][0]) - float(r[0][1])),
    ]


def orthonormalize_so3(r: Sequence[Sequence[float]]) -> Mat:
    """Re-project a drifted 3x3 rotation matrix onto SO(3) via modified Gram-Schmidt."""
    c0 = [float(r[0][0]), float(r[1][0]), float(r[2][0])]
    n0 = norm2(c0)
    if n0 < 1e-12:
        return eye(3)
    u0 = vec_scale(c0, 1.0 / n0)

    c1 = [float(r[0][1]), float(r[1][1]), float(r[2][1])]
    c1 = vec_sub(c1, vec_scale(u0, dot(u0, c1)))
    n1 = norm2(c1)
    if n1 < 1e-12:
        return eye(3)
    u1 = vec_scale(c1, 1.0 / n1)

    u2 = cross(u0, u1)
    return [
        [u0[0], u1[0], u2[0]],
        [u0[1], u1[1], u2[1]],
        [u0[2], u1[2], u2[2]],
    ]
