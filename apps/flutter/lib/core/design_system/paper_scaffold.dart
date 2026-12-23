import 'package:flutter/material.dart';
import 'edugabon_colors.dart';

/// Conteneur offrant le fond papier ivoire texturé officiel EduGabon.
class PaperBackground extends StatelessWidget {
  const PaperBackground({required this.child, super.key});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: EduGabonColors.ivory,
      child: Stack(
        fit: StackFit.expand,
        children: [
          Opacity(
            opacity: 0.16,
            child: Image.asset(
              'assets/images/paper-texture.jpg',
              repeat: ImageRepeat.repeat,
              fit: BoxFit.none,
              errorBuilder: (_, __, ___) => const SizedBox.shrink(),
            ),
          ),
          child,
        ],
      ),
    );
  }
}
