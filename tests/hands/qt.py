"""A Qt window for tests/hands.py. What really happens is written to the file given first."""
import sys

from PySide6.QtWidgets import QApplication, QCheckBox, QComboBox, QLineEdit, QMainWindow, QPushButton, QVBoxLayout, QWidget


def log(text):
    with open(sys.argv[1], "a") as f:
        f.write(f"q {text}\n")


app = QApplication(sys.argv)
win, middle = QMainWindow(), QWidget()
win.setWindowTitle("Cute")
win.setCentralWidget(middle)
rows = QVBoxLayout(middle)
name, greet, agree, secret, colour = QLineEdit(), QPushButton("Greet"), QCheckBox("Agree"), QLineEdit("hunter2"), QComboBox()
name.setPlaceholderText("Your name")
secret.setEchoMode(QLineEdit.EchoMode.Password)
colour.addItems(["Red", "Green"])
greet.clicked.connect(lambda: log(f"greeted {name.text()}"))
agree.toggled.connect(lambda on: log(f"agree {on}"))
colour.currentTextChanged.connect(lambda text: log(f"colour {text}"))
win.menuBar().addMenu("File").addAction("Save").triggered.connect(lambda: log("saved"))
for part in (name, greet, agree, secret, colour):
    rows.addWidget(part)
win.show()
app.exec()
