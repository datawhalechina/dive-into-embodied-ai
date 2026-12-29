"""Minimal, self-contained pure-NumPy CMA-ES optimizer for CPU gait search.

Implements the standard Covariance Matrix Adaptation Evolution Strategy
(Hansen, 2016) in ~90 lines so students can inspect every step without
installing external black-box optimization packages.
"""

from __future__ import annotations

import math
import numpy as np


class CMAES:
    """Covariance Matrix Adaptation Evolution Strategy (maximizes fitness)."""

    def __init__(
        self,
        x0: np.ndarray,
        sigma: float = 0.25,
        popsize: int | None = None,
        seed: int = 0,
        bounds: tuple[np.ndarray, np.ndarray] | None = None,
    ) -> None:
        self.mean = np.asarray(x0, dtype=np.float64).copy()
        self.dim = int(self.mean.size)
        self.sigma = float(sigma)
        self.rng = np.random.default_rng(seed)
        self.bounds = bounds

        # Population and recombination weights
        self.lam = int(popsize) if popsize is not None else 4 + int(3 * math.log(self.dim))
        self.mu = self.lam // 2
        raw_w = np.log(self.mu + 0.5) - np.log(np.arange(1, self.mu + 1, dtype=np.float64))
        self.weights = raw_w / raw_w.sum()
        self.mueff = float(1.0 / np.sum(self.weights ** 2))

        # Step-size control (CSA) and covariance adaptation constants
        n = self.dim
        self.cc = (4.0 + self.mueff / n) / (n + 4.0 + 2.0 * self.mueff / n)
        self.cs = (self.mueff + 2.0) / (n + self.mueff + 5.0)
        self.c1 = 2.0 / ((n + 1.3) ** 2 + self.mueff)
        self.cmu = min(
            1.0 - self.c1,
            2.0 * (self.mueff - 2.0 + 1.0 / self.mueff) / ((n + 2.0) ** 2 + self.mueff),
        )
        self.damps = 1.0 + 2.0 * max(0.0, math.sqrt((self.mueff - 1.0) / (n + 1.0)) - 1.0) + self.cs
        self.chi_n = math.sqrt(n) * (1.0 - 1.0 / (4.0 * n) + 1.0 / (21.0 * n * n))

        # Dynamic state
        self.pc = np.zeros(n, dtype=np.float64)
        self.ps = np.zeros(n, dtype=np.float64)
        self.B = np.eye(n, dtype=np.float64)
        self.D = np.ones(n, dtype=np.float64)
        self.C = np.eye(n, dtype=np.float64)
        self.invsqrtC = np.eye(n, dtype=np.float64)

        self.evals = 0
        self.gen = 0
        self.best_f = -np.inf
        self.best_x = self.mean.copy()

    def ask(self) -> np.ndarray:
        """Sample a batch of candidate parameter vectors of shape (lam, dim)."""
        z = self.rng.standard_normal((self.lam, self.dim))
        xs = self.mean[None, :] + self.sigma * ((z * self.D[None, :]) @ self.B.T)
        if self.bounds is not None:
            lo, hi = self.bounds
            xs = np.clip(xs, lo[None, :], hi[None, :])
        return xs

    def tell(self, xs: np.ndarray, fitness: np.ndarray) -> None:
        """Update mean, step size sigma, and covariance matrix from fitness values."""
        xs = np.asarray(xs, dtype=np.float64)
        fitness = np.asarray(fitness, dtype=np.float64)
        order = np.argsort(-fitness)  # descending: maximize fitness
        self.evals += len(fitness)
        self.gen += 1

        if float(fitness[order[0]]) > self.best_f:
            self.best_f = float(fitness[order[0]])
            self.best_x = xs[order[0]].copy()

        old_mean = self.mean.copy()
        sel = xs[order[: self.mu]]
        self.mean = self.weights @ sel
        if self.bounds is not None:
            lo, hi = self.bounds
            self.mean = np.clip(self.mean, lo, hi)

        # Evolution paths
        y_w = (self.mean - old_mean) / max(self.sigma, 1e-12)
        self.ps = (1.0 - self.cs) * self.ps + math.sqrt(self.cs * (2.0 - self.cs) * self.mueff) * (
            self.invsqrtC @ y_w
        )
        ps_norm = float(np.linalg.norm(self.ps))
        hsig = float(
            ps_norm / math.sqrt(1.0 - (1.0 - self.cs) ** (2 * self.gen)) / self.chi_n
            < (1.4 + 2.0 / (self.dim + 1.0))
        )
        self.pc = (1.0 - self.cc) * self.pc + hsig * math.sqrt(self.cc * (2.0 - self.cc) * self.mueff) * y_w

        # Rank-one and rank-mu covariance update
        y_sel = (sel - old_mean[None, :]) / max(self.sigma, 1e-12)
        rank_mu = (y_sel.T * self.weights[None, :]) @ y_sel
        c1a = self.c1 * (1.0 - (1.0 - hsig * hsig) * self.cc * (2.0 - self.cc))
        self.C = (
            (1.0 - c1a - self.cmu) * self.C
            + self.c1 * np.outer(self.pc, self.pc)
            + self.cmu * rank_mu
        )
        self.C = 0.5 * (self.C + self.C.T)

        # Step-size update (CSA), clamped to prevent collapse or explosion
        self.sigma *= math.exp((self.cs / self.damps) * (ps_norm / self.chi_n - 1.0))
        self.sigma = float(np.clip(self.sigma, 1e-3, 1.0))

        # Eigendecomposition for next generation
        eigvals, eigvecs = np.linalg.eigh(self.C)
        eigvals = np.maximum(eigvals, 1e-12)
        self.D = np.sqrt(eigvals)
        self.B = eigvecs
        self.invsqrtC = (self.B * (1.0 / self.D)[None, :]) @ self.B.T
