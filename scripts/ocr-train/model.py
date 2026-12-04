"""Tiny CNN for seven-segment digit cells (trained from scratch)."""

from __future__ import annotations

import torch
import torch.nn as nn


class TinyDigitNet(nn.Module):
    def __init__(self, num_classes: int = 18, width: int = 16):
        super().__init__()
        w = width
        self.features = nn.Sequential(
            nn.Conv2d(1, w, 3, padding=1), nn.BatchNorm2d(w), nn.ReLU(inplace=True),
            nn.MaxPool2d(2),
            nn.Conv2d(w, w * 2, 3, padding=1), nn.BatchNorm2d(w * 2), nn.ReLU(inplace=True),
            nn.MaxPool2d(2),
            nn.Conv2d(w * 2, w * 4, 3, padding=1), nn.BatchNorm2d(w * 4), nn.ReLU(inplace=True),
            nn.MaxPool2d(2),
            nn.Conv2d(w * 4, w * 4, 3, padding=1), nn.BatchNorm2d(w * 4), nn.ReLU(inplace=True),
            nn.AdaptiveAvgPool2d(1),
        )
        self.classifier = nn.Linear(w * 4, num_classes)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = self.features(x)
        return self.classifier(torch.flatten(x, 1))
