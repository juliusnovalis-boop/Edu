import 'package:flutter/material.dart';
import 'edugabon_colors.dart';

/// Emblème et nom de marque EduGabon fidèle au ruban tricolore Gabon/encre.
class EduGabonBrand extends StatelessWidget {
  const EduGabonBrand({
    this.compact = false,
    this.lightText = false,
    super.key,
  });

  final bool compact;
  final bool lightText;

  @override
  Widget build(BuildContext context) {
    final textColor = lightText ? EduGabonColors.ivory : EduGabonColors.ink;
    final subColor = lightText
        ? EduGabonColors.ivory.withValues(alpha: 0.78)
        : EduGabonColors.mutedForeground;

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: compact ? 36 : 42,
          height: compact ? 36 : 42,
          decoration: BoxDecoration(
            color: lightText ? EduGabonColors.ivory : EduGabonColors.ink,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: EduGabonColors.yellow, width: 2),
          ),
          alignment: Alignment.center,
          child: Text(
            'EG',
            style: TextStyle(
              color: lightText ? EduGabonColors.ink : EduGabonColors.yellow,
              fontWeight: FontWeight.w800,
              fontSize: compact ? 14 : 16,
              letterSpacing: 0.5,
            ),
          ),
        ),
        if (!compact) ...[
          const SizedBox(width: 10),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'EduGabon',
                style: TextStyle(
                  color: textColor,
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                  height: 1.05,
                ),
              ),
              Row(
                children: [
                  _bar(EduGabonColors.emerald),
                  _bar(EduGabonColors.yellow),
                  _bar(EduGabonColors.ink),
                  const SizedBox(width: 6),
                  Text(
                    'Gestion Scolaire',
                    style: TextStyle(
                      color: subColor,
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ],
      ],
    );
  }

  Widget _bar(Color color) => Container(
        width: 8,
        height: 4,
        color: color,
      );
}
